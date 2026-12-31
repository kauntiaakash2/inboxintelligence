import {
  address,
  sized,
  supportedLabel,
  type Metadata,
} from './mailCache/contracts'
import type { EmailMessage } from '../domain/models'
import { GmailError } from '../services/gmailErrors'
import { isRecord } from '../services/gmailAuthorization'
import { removeDirectionOverrides } from '../domain/displayText'
import { validateMessages } from '../domain/validateMessages'
const displaySubject = (subject: string) =>
  removeDirectionOverrides(subject) || '(No subject)'
export function normalizeGmailMetadata(
  value: unknown,
  expectedId: string,
): EmailMessage {
  if (
    !isRecord(value) ||
    value.id !== expectedId ||
    typeof value.internalDate !== 'string' ||
    !/^\d{1,16}$/.test(value.internalDate) ||
    (value.labelIds !== undefined && !Array.isArray(value.labelIds)) ||
    !(value.labelIds ?? []).every(
      (label: unknown) =>
        typeof label === 'string' &&
        sized(label, 512) &&
        !/[\p{Cc}]/u.test(label),
    ) ||
    (value.payload !== undefined && !isRecord(value.payload)) ||
    (value.payload?.headers !== undefined &&
      !Array.isArray(value.payload.headers))
  )
    throw new GmailError('malformed')
  const labels: string[] = value.labelIds ?? []
  const milliseconds = Number(value.internalDate)
  if (
    !Number.isSafeInteger(milliseconds) ||
    !Number.isFinite(new Date(milliseconds).getTime())
  )
    throw new GmailError('malformed')
  const headers = new Map<string, string>()
  for (const header of value.payload?.headers ?? []) {
    if (
      !isRecord(header) ||
      typeof header.name !== 'string' ||
      typeof header.value !== 'string' ||
      !sized(header.name, 128)
    )
      throw new GmailError('malformed')
    if (header.value !== '' && !sized(header.value, 32768))
      throw new GmailError('oversized')
    headers.set(header.name.toLowerCase(), header.value)
  }
  const from = removeDirectionOverrides(headers.get('from') ?? '').trim()
  const match = /^(.*?)<([^<>]+)>$/.exec(from)
  const address = (match?.[2] ?? from).trim()
  const hasAddress = /^[^@\s<>]+@[^@\s<>]+$/.test(address)
  const sender = hasAddress
    ? {
        id: address.toLowerCase(),
        name: match?.[1]?.trim().replace(/^"|"$/g, '') || address,
        address,
      }
    : { id: `unknown:${expectedId}`, name: 'Unknown sender', address: '' }
  const message: EmailMessage = {
    id: expectedId,
    sender,
    subject: displaySubject(headers.get('subject') ?? ''),
    snippet: '',
    receivedAt: new Date(milliseconds).toISOString(),
    labels,
    unread: labels.includes('UNREAD'),
  }
  try {
    return validateMessages([message])[0]!
  } catch {
    throw new GmailError('malformed')
  }
}

// The coordinator receives only the durable allowlist, never an EmailMessage.
export function projectMetadata(message: EmailMessage): Metadata {
  if (message.labels.includes('SPAM') || message.labels.includes('TRASH'))
    throw new GmailError('excluded')
  if (
    !sized(message.sender.name, 1024) ||
    !sized(message.subject, 32768) ||
    message.sender.address.length > 320
  )
    throw new GmailError('oversized')
  if (message.sender.address && !address(message.sender.address))
    throw new GmailError('malformed')
  return {
    senderName: message.sender.name,
    senderAddress: message.sender.address,
    subject: message.subject,
    internalMs: Date.parse(message.receivedAt),
    labels: [...new Set(message.labels.filter(supportedLabel))],
    fetchedAt: Date.now(),
  }
}

// Rebuild the domain record from the durable allowlist. Nothing derived, such
// as the category or unread flag, is stored.
export function hydrateMetadata(
  row: { id: string } & Omit<Metadata, 'fetchedAt'>,
): EmailMessage {
  return validateMessages([
    {
      id: row.id,
      sender: {
        id: row.senderAddress.toLowerCase() || `unknown:${row.id}`,
        name:
          removeDirectionOverrides(row.senderName) ||
          row.senderAddress ||
          'Unknown sender',
        address: row.senderAddress,
      },
      subject: displaySubject(row.subject),
      snippet: '',
      receivedAt: new Date(row.internalMs).toISOString(),
      labels: [...row.labels],
      unread: row.labels.includes('UNREAD'),
    },
  ])[0]!
}

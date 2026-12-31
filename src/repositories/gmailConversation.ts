import type { EmailMessage } from '../domain/models'
import { isRecord } from '../services/gmailAuthorization'
import { GmailError } from '../services/gmailErrors'
import { normalizeGmailMetadata } from './gmailMetadata'
import { GmailRequests, type RequestOptions } from './gmailRequests'

export type Conversation = {
  /** Oldest first. */
  messages: EmailMessage[]
  /** In Spam or Trash. */
  excluded: number
  unreadable: number
  /** Left out by the size limit. */
  older: number
}
const limit = 100

/** Runs only after a click. Reads details for one thread and no bodies. */
export async function loadConversation(
  options: RequestOptions,
  opened: string,
): Promise<Conversation> {
  const items = await new GmailRequests(options).thread(opened)
  const messages: EmailMessage[] = []
  const seen = new Set<string>()
  let excluded = 0
  let unreadable = 0
  for (const item of items) {
    const id = isRecord(item) && typeof item.id === 'string' ? item.id : ''
    if (seen.has(id)) throw new GmailError('malformed')
    seen.add(id)
    try {
      const message = normalizeGmailMetadata(item, id)
      if (message.labels.includes('SPAM') || message.labels.includes('TRASH'))
        excluded++
      else messages.push(message)
    } catch {
      unreadable++
    }
  }
  if (!seen.has(opened)) throw new GmailError('malformed')
  messages.sort(
    (a, b) =>
      a.receivedAt.localeCompare(b.receivedAt) || a.id.localeCompare(b.id),
  )
  const newest = messages.slice(-limit)
  const current = messages.find((message) => message.id === opened)
  const shown =
    current && !newest.includes(current)
      ? [current, ...newest.slice(1)]
      : newest
  return {
    messages: shown,
    excluded,
    unreadable,
    older: messages.length - shown.length,
  }
}

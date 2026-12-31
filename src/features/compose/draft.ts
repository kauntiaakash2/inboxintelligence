import { removeDirectionOverrides } from '../../domain/displayText'

export type Recipient = { name: string; address: string }
export type Draft = {
  to: string
  cc: string
  bcc: string
  subject: string
  body: string
  /** The original's Message-ID header, already checked. */
  inReplyTo?: string
  threadId?: string
  /** Something about the original to see before sending. */
  notice?: string
}
export type Review = Readonly<{
  from: Recipient
  to: readonly Recipient[]
  cc: readonly Recipient[]
  bcc: readonly Recipient[]
  subject: string
  body: string
  inReplyTo?: string
  threadId?: string
  warnings: readonly string[]
}>
export type Original = {
  sender: Recipient
  subject: string
  receivedAt: string
  body: string
  messageId?: string
  replyTo?: string
  threadId?: string
  to?: string
  cc?: string
}
const maxBody = 500000
const maxSubject = 500
const maxRecipients = 100
const many = 20
// Names in Persian, Hindi and others need the two joining characters.
const control = /(?![\u200c\u200d])[\p{Cc}\p{Cf}\u2028\u2029]/u
const label = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?'
const mailbox = new RegExp(
  `^[a-z0-9!#$%&'*+/=?^_\`{|}~-]+(?:\\.[a-z0-9!#$%&'*+/=?^_\`{|}~-]+)*@${label}(?:\\.${label})+$`,
  'i',
)
const messageId =
  /^<[\x21-\x3b\x3d\x3f-\x7e]{1,250}@[\x21-\x3b\x3d\x3f-\x7e]{1,250}>$/

/** Valid spelling says nothing about whether the mailbox exists. */
export function parseRecipients(text: string): {
  ok: Recipient[]
  bad: string[]
} {
  const parts: string[] = []
  let part = ''
  let quoted = false
  for (let at = 0; at < text.length; at++) {
    const char = text[at]!
    if (quoted && char === '\\') {
      part += char + (text[++at] ?? '')
      continue
    }
    if (char === '"') quoted = !quoted
    if (!quoted && (char === ',' || char === ';')) {
      parts.push(part)
      part = ''
    } else part += char
  }
  parts.push(part)
  const ok = new Map<string, Recipient>()
  const bad: string[] = []
  for (const raw of parts) {
    const value = raw.trim()
    if (!value) continue
    // Long input could make the pattern below slow.
    if (value.length > 1000) {
      bad.push(value)
      continue
    }
    const match =
      /^(?:("(?:[^"\\]|\\.)*"|[^"<>@]*?)\s*<([^<>]*)>|([^<>"\s]+))$/.exec(value)
    const address = (match?.[2] ?? match?.[3] ?? '').trim()
    if (control.test(value) || address.length > 254 || !mailbox.test(address)) {
      bad.push(value)
      continue
    }
    const name = (match?.[1] ?? '')
      .trim()
      .replace(/^"(.*)"$/, '$1')
      .replace(/\\(.)/g, '$1')
    const key = address.toLowerCase()
    if (!ok.has(key)) ok.set(key, { name, address })
  }
  return { ok: [...ok.values()], bad }
}
const visible = (value: string) => {
  const text = value.replace(/[\p{Cc}\p{Cf}]/gu, '·')
  return text.length > 60 ? text.slice(0, 60) + '…' : text
}
export function formatRecipient({ name, address }: Recipient): string {
  const clean = name.replace(/(?![\u200c\u200d])[\p{Cc}\p{Cf}]/gu, '').trim()
  if (!clean) return address
  return /^[\p{L}\p{M}\p{N} '-]+$/u.test(clean)
    ? `${clean} <${address}>`
    : `"${clean.replace(/["\\]/g, '\\$&')}" <${address}>`
}

/** Freezes exactly what would be sent. Any later edit needs a new review. */
export function reviewDraft(
  draft: Draft,
  from: Recipient,
): { ok: true; review: Review } | { ok: false; problems: string[] } {
  const problems: string[] = []
  const used = new Set<string>()
  const read = (field: 'to' | 'cc' | 'bcc', name: string) => {
    const { ok, bad } = parseRecipients(draft[field])
    for (const value of bad)
      problems.push(`Check the address "${visible(value)}" in ${name}.`)
    return Object.freeze(
      ok
        .filter(({ address }) => {
          const key = address.toLowerCase()
          return !used.has(key) && used.add(key)
        })
        .map((item) => Object.freeze(item)),
    )
  }
  const to = read('to', 'To')
  const cc = read('cc', 'Cc')
  const bcc = read('bcc', 'Bcc')
  const total = to.length + cc.length + bcc.length
  if (!total && !problems.length) problems.push('Add at least one recipient.')
  if (total > maxRecipients)
    problems.push(`Use at most ${maxRecipients} recipients.`)
  if (/[\p{Cc}\u2028\u2029]/u.test(draft.subject))
    problems.push('Remove line breaks from the subject.')
  if (draft.subject.length > maxSubject)
    problems.push(`Shorten the subject to ${maxSubject} characters.`)
  if (draft.body.length > maxBody)
    problems.push(`Shorten the message to ${maxBody} characters.`)
  if (problems.length) return { ok: false, problems }
  const subject = draft.subject.trim()
  const warnings = [
    draft.notice,
    !subject && 'The subject is empty.',
    !draft.body.trim() && 'The message is empty.',
    total > many && `This goes to ${total} people.`,
  ].filter((item): item is string => Boolean(item))
  return {
    ok: true,
    review: Object.freeze({
      from: Object.freeze({ ...from }),
      to,
      cc,
      bcc,
      subject,
      body: draft.body,
      ...(draft.inReplyTo && messageId.test(draft.inReplyTo)
        ? { inReplyTo: draft.inReplyTo }
        : {}),
      ...(draft.threadId ? { threadId: draft.threadId } : {}),
      warnings: Object.freeze(warnings),
    }),
  }
}

function base64(text: string) {
  let binary = ''
  for (const byte of new TextEncoder().encode(text))
    binary += String.fromCharCode(byte)
  return btoa(binary)
}
/** RFC 2047 words of at most 75 characters, never splitting a character. */
function encodeWords(text: string): string {
  if (/^[\x20-\x7e]*$/.test(text) && !text.includes('=?') && text.length <= 60)
    return text
  const words: string[] = []
  let word = ''
  const encoder = new TextEncoder()
  for (const char of text) {
    if (encoder.encode(word + char).length > 45) {
      words.push(word)
      word = ''
    }
    word += char
  }
  words.push(word)
  return words.map((item) => `=?UTF-8?B?${base64(item)}?=`).join('\r\n ')
}
function encodeRecipient({ name, address }: Recipient) {
  const text = formatRecipient({ name, address })
  if (/^[\x20-\x7e]*$/.test(text) && !text.includes('=?') && text.length <= 100)
    return text
  return `${encodeWords(name)}\r\n <${address}>`
}

/** Plain text only. Every header value is validated or encoded first. */
export function buildMime(review: Review): string {
  const list = (items: readonly Recipient[]) =>
    items.map(encodeRecipient).join(',\r\n ')
  const headers = [
    `From: ${encodeRecipient(review.from)}`,
    review.to.length && `To: ${list(review.to)}`,
    review.cc.length && `Cc: ${list(review.cc)}`,
    review.bcc.length && `Bcc: ${list(review.bcc)}`,
    `Subject: ${encodeWords(review.subject)}`,
    review.inReplyTo && `In-Reply-To: ${review.inReplyTo}`,
    review.inReplyTo && `References: ${review.inReplyTo}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
  ].filter(Boolean)
  const body = base64(review.body.replace(/\r\n|\r|\n/g, '\r\n'))
  return (
    headers.join('\r\n') +
    '\r\n\r\n' +
    (body.match(/.{1,76}/g) ?? []).join('\r\n')
  )
}

const day = (value: string) =>
  new Date(value).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
// Email text is quoted as text. It is never treated as markup or headers.
const clean = (value: string) =>
  removeDirectionOverrides(value).replace(/\p{Cc}/gu, ' ')
const prefixed = (prefix: string, pattern: RegExp, subject: string) =>
  pattern.test(subject) ? clean(subject) : `${prefix} ${clean(subject)}`.trim()

export function replyDraft(
  original: Original,
  me: Recipient,
  all: boolean,
): Draft {
  const replyTo = parseRecipients(original.replyTo ?? '').ok
  const to = replyTo.length ? replyTo : [original.sender]
  const elsewhere = to.some(
    ({ address }) =>
      address.toLowerCase() !== original.sender.address.toLowerCase(),
  )
  const skip = new Set([me, ...to].map(({ address }) => address.toLowerCase()))
  const cc = all
    ? parseRecipients([original.to, original.cc].filter(Boolean).join(',')).ok
    : []
  return {
    to: to.map(formatRecipient).join(', '),
    cc: cc
      .filter(({ address }) => !skip.has(address.toLowerCase()))
      .map(formatRecipient)
      .join(', '),
    bcc: '',
    subject: prefixed('Re:', /^\s*re\s*:/i, original.subject),
    body: `\n\nOn ${day(original.receivedAt)}, ${clean(original.sender.name || original.sender.address)} wrote:\n${original.body
      .split(/\r\n|\r|\n/)
      .map((line) => ('> ' + line).trimEnd())
      .join('\n')}`,
    ...(original.messageId && messageId.test(original.messageId)
      ? { inReplyTo: original.messageId }
      : {}),
    ...(original.threadId ? { threadId: original.threadId } : {}),
    ...(elsewhere
      ? {
          notice: `This message asks for replies to go to ${to.map(({ address }) => address).join(', ')}, not to its sender.`,
        }
      : {}),
  }
}
export function forwardDraft(original: Original): Draft {
  return {
    to: '',
    cc: '',
    bcc: '',
    subject: prefixed('Fwd:', /^\s*fwd?\s*:/i, original.subject),
    body: `\n\n---------- Forwarded message ----------\nFrom: ${clean(formatRecipient(original.sender))}\nDate: ${day(original.receivedAt)}\nSubject: ${clean(original.subject)}\n\n${original.body}`,
  }
}

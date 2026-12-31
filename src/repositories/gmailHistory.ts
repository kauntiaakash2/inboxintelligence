import { isRecord } from '../services/gmailAuthorization'
import { GmailError } from '../services/gmailErrors'
import { historyId, id } from './mailCache/contracts'

/** How a message was last touched. Its details are always read again. */
export type Touch = 'deleted' | 'added' | 'returned' | 'changed'
export type HistoryPage = {
  /** One entry per message, however many changes it had. */
  touched: Map<string, Touch>
  /** The marker that is safe to save once this page is applied. */
  marker: string
  next: string | null
}
const rank: Record<Touch, number> = {
  changed: 0,
  returned: 1,
  added: 2,
  deleted: 3,
}
function list(value: unknown): unknown[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw new GmailError('malformed')
  return value
}
export function parseHistory(
  raw: unknown,
  validToken: (value: unknown) => value is string,
): HistoryPage {
  const bad = () => new GmailError('malformed')
  if (
    !isRecord(raw) ||
    Object.keys(raw).some(
      (key) => !['history', 'historyId', 'nextPageToken'].includes(key),
    ) ||
    !historyId(raw.historyId) ||
    (raw.nextPageToken !== undefined && !validToken(raw.nextPageToken))
  )
    throw bad()
  const touched = new Map<string, Touch>()
  let last: string | null = null
  function touch(item: unknown, kind: Touch) {
    if (!isRecord(item) || !isRecord(item.message) || !id(item.message.id))
      throw bad()
    const old = touched.get(item.message.id)
    if (!old || rank[kind] > rank[old]) touched.set(item.message.id, kind)
  }
  for (const record of list(raw.history)) {
    if (!isRecord(record) || !historyId(record.id)) throw bad()
    if (last !== null && BigInt(record.id) < BigInt(last)) throw bad()
    last = record.id
    for (const item of list(record.messagesAdded)) touch(item, 'added')
    for (const item of list(record.labelsAdded)) touch(item, 'changed')
    for (const item of list(record.labelsRemoved)) {
      const removed = isRecord(item) ? list(item.labelIds) : []
      // Leaving Spam or Trash brings a message back into coverage.
      touch(
        item,
        removed.includes('TRASH') || removed.includes('SPAM')
          ? 'returned'
          : 'changed',
      )
    }
    for (const item of list(record.messagesDeleted)) touch(item, 'deleted')
  }
  const next = raw.nextPageToken ?? null
  // Records arrive oldest first. Before the last page, only the records seen
  // so far may be skipped next time.
  const marker = next === null ? raw.historyId : last
  if (marker === null) {
    // An empty page with a successor proves nothing about the position.
    return { touched, marker: '', next }
  }
  return { touched, marker, next }
}

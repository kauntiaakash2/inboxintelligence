import {
  ensure,
  entry,
  id,
  type Account,
  type Entry,
  type Failure,
  type History,
  type Metadata,
} from './contracts'

/** What a refresh needs to know about a saved row. Never leaves the writer. */
export type Known = { internalMs: number | null; fetchedAt: number | null }
export type Change = { id: string } & (
  { metadata: Metadata } | { failure: Failure } | { removed: true }
)
export type Batch = {
  changes: Change[]
  history: History
  /** Set by a full recheck, which knows how far the listing reached. */
  stop?: 'cap' | 'exhausted'
  /** A recheck decides coverage itself, so older messages may enter. */
  anyAge?: boolean
}
export const known = (row: Entry): Known =>
  row.state === 'indexed'
    ? { internalMs: row.internalMs, fetchedAt: row.fetchedAt }
    : { internalMs: null, fetchedAt: null }

/**
 * Plans one atomic batch. Saved mail stays the newest continuous set within
 * the limit: older messages do not enter once the limit cut the listing off.
 */
export function plan(a: Account, saved: ReadonlyMap<string, Known>, b: Batch) {
  const rows = new Map(saved)
  const writes = new Map<string, Entry>()
  const deletes = new Set<string>()
  const counts = { added: 0, updated: 0, removed: 0 }
  const j = a.job
  if (b.stop) j.stop = b.stop
  const dates = [...saved.values()].flatMap((r) => r.internalMs ?? [])
  const floor =
    j.stop === 'cap' && !b.anyAge && dates.length
      ? dates.reduce((x, y) => Math.min(x, y))
      : -Infinity
  for (const change of b.changes) {
    ensure(id(change.id))
    const old = rows.get(change.id)
    if ('removed' in change) {
      if (!old) continue
      rows.delete(change.id)
      writes.delete(change.id)
      deletes.add(change.id)
      counts.removed++
      continue
    }
    const key = { partition: a.key, id: change.id }
    let row: Entry
    if ('failure' in change) {
      // An unreadable update never replaces a readable saved copy.
      if (old) continue
      row = { ...key, state: 'failed', attempts: 1, failure: change.failure }
    } else {
      if (!old && change.metadata.internalMs < floor) continue
      row = { ...key, state: 'indexed', ...change.metadata }
    }
    entry(row, a)
    if (old) counts.updated++
    else counts.added++
    rows.set(change.id, known(row))
    writes.set(change.id, row)
    deletes.delete(change.id)
  }
  if (rows.size > j.limit) {
    const oldest = [...rows]
      // Unreadable rows have no date. They go last, only to keep the limit.
      .sort(
        (x, y) =>
          (x[1].internalMs ?? Infinity) - (y[1].internalMs ?? Infinity) || 0,
      )
      .slice(0, rows.size - j.limit)
    for (const [message] of oldest) {
      rows.delete(message)
      writes.delete(message)
      if (saved.has(message)) deletes.add(message)
    }
    j.stop = 'cap'
  }
  if (a.corrections && deletes.size) {
    // A deleted message takes its own correction with it.
    a.corrections = a.corrections.filter(
      (item) => item.target === 'sender' || !deletes.has(item.key),
    )
    if (!a.corrections.length) delete a.corrections
  }
  j.selectedCount = rows.size
  // Every saved row cost at least one request.
  j.reservations = Math.max(j.reservations, rows.size)
  a.history = b.history
  return { rows, writes, deletes, counts }
}

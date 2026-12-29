import {
  ensure,
  entry,
  exact,
  id,
  scope,
  sized,
  type Account,
  type Entry,
  type Job,
  type Failure,
  type Metadata,
} from './contracts'

export function initial(limit: number, now: number): Job {
  return {
    schema: 1,
    jobId: crypto.randomUUID(),
    runId: null,
    state: 'preparing',
    limit,
    scope,
    cursor: null,
    stop: 'open',
    seen: [],
    restarts: 0,
    selectedCount: 0,
    listAttempts: 0,
    reservations: 0,
    duplicates: 0,
    retryAfterMs: null,
    updatedAt: now,
    reason: null,
  }
}
export type Outcome = { id: string; attempt: number } & (
  { metadata: Metadata } | { failure: Failure } | { defer: true }
)
export function settle(a: Account, row: Entry, outcome: Outcome): Entry {
  const key = { partition: a.key, id: row.id }
  ensure(
    row.state === 'pending' &&
      row.attempts > 0 &&
      outcome.id === row.id &&
      row.attempts === outcome.attempt,
    'stale',
  )
  let next: Entry
  if ('defer' in outcome) {
    exact(outcome, 'id attempt defer')
    ensure(outcome.defer === true && row.attempts < 3)
    return row
  }
  if ('failure' in outcome) {
    exact(outcome, 'id attempt failure')
    next = {
      ...key,
      state: 'failed',
      attempts: row.attempts,
      failure: outcome.failure,
    }
  } else {
    exact(outcome, 'id attempt metadata')
    const m = outcome.metadata
    exact(m, 'senderName senderAddress subject internalMs labels fetchedAt')
    ensure(Array.isArray(m.labels) && m.labels.length <= 11)
    next = {
      ...key,
      state: 'indexed',
      senderName: m.senderName,
      senderAddress: m.senderAddress,
      subject: m.subject,
      internalMs: m.internalMs,
      labels: [...m.labels],
      fetchedAt: m.fetchedAt,
    }
  }
  entry(next, a)
  return next
}
export function advance(j: Job, pending: number, failed: number) {
  j.state = pending
    ? 'importing'
    : j.stop === 'open'
      ? 'discovering'
      : failed
        ? 'completedWithFailures'
        : 'completed'
  if (j.state.startsWith('completed')) j.runId = null
}
export function register(
  a: Account,
  known: Set<string>,
  ids: string[],
  cursor: string | null,
  hash: string | null,
) {
  const j = a.job
  ensure(
    j.state === 'discovering' &&
      j.listAttempts > 0 &&
      ids.length <= Math.min(100, j.limit - j.selectedCount),
  )
  const rows: Entry[] = []
  for (const message of ids) {
    ensure(id(message))
    if (known.has(message)) {
      j.duplicates++
      continue
    }
    known.add(message)
    rows.push({ partition: a.key, id: message, state: 'pending', attempts: 0 })
  }
  if (cursor !== null) {
    ensure(
      sized(cursor, 4096) &&
        hash &&
        j.seen.length < 500 &&
        !j.seen.includes(hash),
    )
    j.seen.push(hash)
  }
  j.selectedCount += rows.length
  j.listAttempts = 0
  j.stop =
    cursor === null ? 'exhausted' : j.selectedCount === j.limit ? 'cap' : 'open'
  j.cursor = j.stop === 'open' ? cursor : null
  if (!j.cursor) j.seen = []
  return rows
}

export type Gate = {
  until: number | null
  stop?: 'permission' | 'quota' | 'invalidPage' | 'network' | 'budget' | 'rate'
}
export function gate(j: Job, policy: Gate) {
  j.retryAfterMs = policy.until
  j.reason = policy.stop ?? (policy.until === null ? null : 'rate')
  if (policy.stop) {
    j.runId = null
    j.state = policy.stop === 'rate' ? 'paused' : 'failed'
  }
}
export function ready(j: Job, now: number, size: number) {
  ensure(j.retryAfterMs === null || now >= j.retryAfterMs, 'busy')
  ensure(j.reservations + size <= 20000)
  j.retryAfterMs = null
  j.reason = null
}

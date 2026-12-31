import { categories, priorities } from '../../domain/models'
import { maxCorrections, type Correction } from '../../domain/corrections'
export const windowMs = 30 * 86400000
export const scope = 'gmail-excluding-spam-trash-v1'
const labels = [
  'INBOX',
  'SENT',
  'DRAFT',
  'IMPORTANT',
  'STARRED',
  'UNREAD',
  'CATEGORY_PERSONAL',
  'CATEGORY_SOCIAL',
  'CATEGORY_PROMOTIONS',
  'CATEGORY_UPDATES',
  'CATEGORY_FORUMS',
] as const
export function supportedLabel(
  label: string,
): label is (typeof labels)[number] {
  return labels.some((item) => item === label)
}
const failures = [
  'missing',
  'malformed',
  'tooLarge',
  'network',
  'unavailable',
  'uncertain',
  'excluded',
] as const
const states = [
  'preparing',
  'discovering',
  'importing',
  'paused',
  'interrupted',
  'recovering',
  'completed',
  'completedWithFailures',
  'failed',
  'cancelled',
] as const
const reasons = [
  'user',
  'authorization',
  'rate',
  'network',
  'quota',
  'permission',
  'invalidPage',
  'budget',
  'interruption',
] as const
export type Failure = (typeof failures)[number]
export function recoverable(code: Failure) {
  return code === 'network' || code === 'unavailable' || code === 'uncertain'
}
export type Metadata = {
  senderName: string
  senderAddress: string
  subject: string
  internalMs: number
  labels: (typeof labels)[number][]
  fetchedAt: number
}
type Key = { partition: string; id: string }
export type Entry = Key &
  (
    | { state: 'pending'; attempts: number }
    | { state: 'failed'; attempts: number; failure: Failure }
    | ({ state: 'indexed' } & Metadata)
  )
export type Job = {
  schema: 1
  jobId: string
  runId: string | null
  state: (typeof states)[number]
  limit: number
  scope: typeof scope
  cursor: string | null
  stop: 'open' | 'cap' | 'exhausted'
  seen: string[]
  restarts: number
  selectedCount: number
  listAttempts: number
  reservations: number
  duplicates: number
  retryAfterMs: number | null
  updatedAt: number
  reason: (typeof reasons)[number] | null
}
/** Gmail's change marker. IDs are opaque decimal strings, never numbers. */
export type History = {
  id: string | null
  /** 'recheck': the marker expired, so only a full comparison is reliable. */
  state: 'ready' | 'recheck'
  /** When an unfinished recheck started. Rows fetched since are done. */
  since: number | null
  checkedAt: number | null
  retryAfterMs: number | null
}
export type Root = { key: 'root'; epoch: string }
export type Account = {
  key: string
  generation: string
  enabledAt: number
  consentAt: number
  expiresAt: number
  job: Job
  /** Absent on accounts saved before change tracking existed. */
  history?: History
  /** Absent until the first correction. */
  corrections?: Correction[]
}
export type Code =
  | 'locked'
  | 'stale'
  | 'busy'
  | 'invalid'
  | 'blocked'
  | 'quota'
  | 'unavailable'
  | 'upgrade'
  | 'aborted'
export class CacheError extends Error {
  constructor(readonly code: Code) {
    super(code)
  }
}
export function ensure(ok: unknown, code: Code = 'invalid'): asserts ok {
  if (!ok) throw new CacheError(code)
}
function record(v: unknown): asserts v is Record<string, unknown> {
  ensure(
    v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype,
  )
}
export function exact(
  v: unknown,
  keys: string,
): asserts v is Record<string, unknown> {
  record(v)
  const names = keys.split(' ')
  ensure(
    Reflect.ownKeys(v).length === names.length &&
      names.every(
        (k) =>
          Object.hasOwn(v, k) &&
          Object.getOwnPropertyDescriptor(v, k)?.enumerable &&
          Object.hasOwn(Object.getOwnPropertyDescriptor(v, k) ?? {}, 'value'),
      ),
  )
}
const encoder = new TextEncoder()
export function sized(v: unknown, max: number): v is string {
  return (
    typeof v === 'string' &&
    v.length > 0 &&
    v.length <= max &&
    encoder.encode(v).length <= max
  )
}
export const address = (v: unknown) =>
  sized(v, 320) && /^[^@\s<>\p{Cc}]+@[^@\s<>\p{Cc}]+$/u.test(v)
export const id = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(v)
export const digest = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)
const uuid = (v: unknown) =>
  typeof v === 'string' &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
    v,
  )
export function count(v: unknown, max: number): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max
}
export const time = (v: unknown) => count(v, 8640000000000000)
function member<T extends string>(v: unknown, set: readonly T[]): v is T {
  return typeof v === 'string' && set.some((k) => k === v)
}
function distinct(v: unknown, max: number, valid: (item: unknown) => boolean) {
  return (
    Array.isArray(v) &&
    v.length <= max &&
    Reflect.ownKeys(v).length === v.length + 1 &&
    new Set(v).size === v.length &&
    Array.from(v).every(valid)
  )
}
export function root(v: unknown): asserts v is Root {
  exact(v, 'key epoch')
  ensure(v.key === 'root' && uuid(v.epoch))
}
export function job(v: unknown): asserts v is Job {
  exact(
    v,
    'schema jobId runId state limit scope cursor stop seen restarts selectedCount listAttempts reservations duplicates retryAfterMs updatedAt reason',
  )
  ensure(
    v.schema === 1 &&
      uuid(v.jobId) &&
      member(v.state, states) &&
      v.scope === scope,
  )
  const active = ['discovering', 'importing', 'recovering'].includes(v.state)
  ensure(active ? uuid(v.runId) : v.runId === null)
  ensure(count(v.limit, 5000) && v.limit > 0 && count(v.selectedCount, v.limit))
  ensure(
    member(v.stop, ['open', 'cap', 'exhausted']) &&
      distinct(v.seen, 500, digest) &&
      Array.isArray(v.seen),
  )
  ensure(
    v.cursor === null
      ? v.seen.length === 0
      : sized(v.cursor, 4096) && v.seen.length > 0 && v.stop === 'open',
  )
  ensure(
    count(v.restarts, 1) &&
      count(v.listAttempts, 3) &&
      count(v.reservations, 20000) &&
      v.reservations >= v.listAttempts &&
      count(v.duplicates, 2000000),
  )
  ensure(
    time(v.updatedAt) &&
      (v.retryAfterMs === null || time(v.retryAfterMs)) &&
      (v.reason === null || member(v.reason, reasons)),
  )
  if (v.state === 'cancelled') ensure(v.cursor === null)
  else if (v.stop === 'open')
    ensure(v.selectedCount < v.limit && !v.state.startsWith('completed'))
  else
    ensure(
      v.listAttempts === 0 &&
        // A refresh can remove messages after the limit was reached.
        v.state !== 'discovering',
    )
  if (v.state === 'preparing')
    ensure(
      v.selectedCount === 0 &&
        v.stop === 'open' &&
        v.reservations === 0 &&
        v.cursor === null,
    )
  if (v.state === 'importing')
    ensure(v.listAttempts === 0 && v.selectedCount > 0)
  if (v.state === 'paused') ensure(v.reason === 'user' || v.reason === 'rate')
  if (v.state === 'cancelled') ensure(v.reason === 'user')
  if (v.state === 'preparing')
    ensure(
      v.reason === null &&
        v.retryAfterMs === null &&
        v.duplicates === 0 &&
        v.restarts === 0,
    )
  if (v.retryAfterMs !== null)
    ensure(v.reason === 'rate' || v.state === 'failed')
  if (v.state === 'interrupted')
    ensure(v.reason === 'authorization' || v.reason === 'interruption')
  if (v.state === 'failed') ensure(v.reason !== null)
  if (active)
    ensure(v.retryAfterMs === null ? v.reason === null : v.reason === 'rate')
  if (v.state.startsWith('completed'))
    ensure(
      (v.reason === null && v.retryAfterMs === null) ||
        (v.state === 'completedWithFailures' &&
          v.reason === 'rate' &&
          v.retryAfterMs !== null),
    )
}
export const historyId = (v: unknown): v is string =>
  typeof v === 'string' && /^[1-9]\d{0,19}$/.test(v)
function history(v: unknown): asserts v is History {
  exact(v, 'id state since checkedAt retryAfterMs')
  ensure(
    (v.id === null || historyId(v.id)) &&
      member(v.state, ['ready', 'recheck']) &&
      (v.state === 'ready'
        ? v.id !== null && v.since === null
        : (v.id === null) === (v.since === null)) &&
      [v.since, v.checkedAt, v.retryAfterMs].every(
        (item) => item === null || time(item),
      ),
  )
}
export function correction(v: unknown): asserts v is Correction {
  exact(v, 'target key category priority at')
  ensure(
    (v.target === 'message'
      ? id(v.key)
      : v.target === 'sender' &&
        address(v.key) &&
        v.key === String(v.key).toLowerCase()) &&
      member(v.category, categories) &&
      member(v.priority, priorities) &&
      time(v.at),
  )
}
export function account(v: unknown, key: string): asserts v is Account {
  record(v)
  const optional = ['history', 'corrections'].filter((k) => Object.hasOwn(v, k))
  exact(
    v,
    ['key generation enabledAt consentAt expiresAt job', ...optional].join(' '),
  )
  if ('history' in v) history(v.history)
  if ('corrections' in v) {
    ensure(
      Array.isArray(v.corrections) && v.corrections.length <= maxCorrections,
    )
    v.corrections.forEach(correction)
    ensure(
      new Set(v.corrections.map((c: Correction) => c.target + ' ' + c.key))
        .size === v.corrections.length,
    )
  }
  ensure(digest(key) && v.key === key && uuid(v.generation))
  ensure(
    time(v.enabledAt) &&
      time(v.consentAt) &&
      time(v.expiresAt) &&
      v.enabledAt <= v.consentAt &&
      v.expiresAt === v.consentAt + windowMs,
  )
  job(v.job)
  ensure(v.job.updatedAt >= v.enabledAt && v.job.updatedAt < v.expiresAt)
}
export function entry(v: unknown, a: Account): asserts v is Entry {
  record(v)
  const base = 'partition id state '
  if (v.state === 'indexed') {
    exact(
      v,
      base + 'senderName senderAddress subject internalMs labels fetchedAt',
    )
    ensure(
      sized(v.senderName, 1024) &&
        (v.senderAddress === '' || address(v.senderAddress)) &&
        sized(v.subject, 32768),
    )
    ensure(
      time(v.internalMs) &&
        time(v.fetchedAt) &&
        v.fetchedAt >= a.enabledAt &&
        v.fetchedAt < a.expiresAt,
    )
    ensure(distinct(v.labels, labels.length, (item) => member(item, labels)))
  } else {
    ensure(v.state === 'pending' || v.state === 'failed')
    exact(v, base + (v.state === 'failed' ? 'attempts failure' : 'attempts'))
    ensure(
      count(v.attempts, 3) &&
        (v.state === 'pending' ||
          (v.attempts > 0 && member(v.failure, failures))),
    )
  }
  ensure('partition' in v && v.partition === a.key && 'id' in v && id(v.id))
}
export function summary(a: Account, rows: unknown[]) {
  const j = a.job
  ensure(rows.length === j.selectedCount)
  let retryable = 0,
    indexed = 0,
    failed = 0,
    pending = 0,
    oldest: number | null = null,
    newest: number | null = null
  const ids = new Set<string>()
  for (const row of rows) {
    entry(row, a)
    ensure(!ids.has(row.id))
    ids.add(row.id)
    if (row.state === 'indexed') {
      indexed++
      oldest = Math.min(oldest ?? row.fetchedAt, row.fetchedAt)
      newest = Math.max(newest ?? row.fetchedAt, row.fetchedAt)
    } else if (row.state === 'failed') {
      failed++
      if (recoverable(row.failure)) retryable++
    } else pending++
  }
  ensure(j.reservations >= indexed + failed + j.listAttempts)
  if (j.state === 'importing') ensure(pending > 0)
  if (
    j.state === 'discovering' ||
    j.state.startsWith('completed') ||
    j.state === 'cancelled'
  )
    ensure(!pending)
  if (j.state === 'completed' || j.state === 'cancelled') ensure(!failed)
  if (j.state === 'completedWithFailures') ensure(failed > 0)
  return {
    listAttempts: j.listAttempts,
    retryable,
    reason: j.reason,
    retryAfterMs: j.retryAfterMs,
    restarts: j.restarts,
    discovered: rows.length,
    indexed,
    failed,
    pending,
    oldest,
    newest,
    duplicates: j.duplicates,
    state: j.state,
    stop: j.stop,
    limit: j.limit,
    reservations: j.reservations,
    updatedAt: j.updatedAt,
    history: a.history ?? null,
  }
}

import {
  account,
  address,
  CacheError,
  count,
  ensure,
  entry,
  id,
  root,
  recoverable,
  type Job,
  sized,
  summary,
  windowMs,
  type Account,
  correction,
  type Entry,
  type History,
  historyId,
} from './contracts'
import {
  changeCorrections,
  maxCorrections,
  type Correction,
  type CorrectionChange,
} from '../../domain/corrections'
import { known, plan, type Batch, type Known } from './refresh'
import {
  connect,
  databaseName,
  request,
  transaction,
  type Stores,
} from './database'
import {
  gate,
  ready,
  type Gate,
  advance,
  initial,
  register,
  settle,
  type Outcome,
} from './job'

async function sha(value: string) {
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(value),
  )
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
}
const range = (key: string) => IDBKeyRange.bound([key], [key, []], false, true)
async function epoch(s: Stores) {
  const r: unknown = await request(s.control.get('root'))
  root(r)
  return r.epoch
}
async function load(s: Stores, key: string) {
  const a: unknown = await request(s.control.get(key))
  ensure(a, 'stale')
  account(a, key)
  return a
}
async function snapshot(s: Stores, a: Account) {
  const rows: Entry[] = await request(s.entries.getAll(range(a.key), 5001))
  return { rows, stats: summary(a, rows) }
}
type Session = {
  email: string
  signal: AbortSignal
  continuity: boolean
  verify?: (
    refs: readonly { id: string; internalMs: number }[],
    recheck: () => Promise<void>,
  ) => Promise<void>
}
type Binding = {
  emptyOnly?: boolean
  session: Session
  key: string
  epoch: string
  generation: string | null
  signal: AbortSignal
  continuity: boolean
}
export type Permit = Readonly<{ kind: 'intent' | 'handle' }>
type Fence = { jobId: string; runId: string | null }
type Reservation = { id: string; attempt: number }
export interface Writer {
  status(): Pick<
    Job,
    | 'stop'
    | 'limit'
    | 'listAttempts'
    | 'reservations'
    | 'duplicates'
    | 'retryAfterMs'
    | 'reason'
    | 'state'
    | 'restarts'
    | 'updatedAt'
  > & {
    discovered: number
    pending: number
    indexed: number
    failed: number
    retryable: number
    history: History | null
  }
  pageFailure(policy: Gate | 'restart'): Promise<void>
  pending(): Promise<string[]>
  reservePage(): Promise<string | null>
  /** The baseline is the change marker read before the first listing. */
  page(ids: string[], next: string | null, baseline?: string): Promise<void>
  reserve(ids: string[]): Promise<Reservation[]>
  commit(results: Outcome[], policy?: Gate): Promise<void>
  pause(policy?: Gate): Promise<void>
}

export interface Refresher {
  history: History | null
  limit: number
  rows(): ReadonlyMap<string, Known>
  /** Saves every change and the marker together, or nothing. */
  save(
    batch: Batch,
  ): Promise<{ added: number; updated: number; removed: number }>
}

// The composition root supplies a trusted session resolver. No UI or live
// provider supplies one in 4B. Permit identity is local to this instance.
export class MailCache {
  #permits = new WeakMap<Permit, Binding>()
  #channel: BroadcastChannel
  #lifetime = new AbortController()
  private constructor(
    private db: IDBDatabase,
    private resolve: () => Session | null,
    private now: () => number,
    private invalidate: () => void,
  ) {
    this.#channel = new BroadcastChannel(databaseName)
    this.#channel.onmessage = (e) => {
      if (e.data === 'invalidate') this.invalidate()
    }
    db.onversionchange = db.onclose = () => {
      this.close()
      this.invalidate()
    }
  }
  static async create(
    resolve: () => Session | null,
    now = Date.now,
    invalidate = () => {},
    purgeOnOpen = true,
  ) {
    let db: IDBDatabase | undefined
    try {
      ensure(
        navigator.locks &&
          typeof BroadcastChannel === 'function' &&
          crypto.subtle,
        'unavailable',
      )
      db = await connect()
      const cache = new MailCache(db, resolve, now, invalidate)
      try {
        if (purgeOnOpen) await cache.purgeExpired()
        return cache
      } catch (error) {
        // A damaged root must not prevent explicit unauthenticated clear-all.
        // All account operations independently validate the root.
        if (error instanceof CacheError && error.code === 'invalid')
          return cache
        cache.close()
        throw error
      }
    } catch (e) {
      db?.close()
      throw e instanceof CacheError ? e : new CacheError('unavailable')
    }
  }
  close() {
    this.#lifetime.abort()
    this.#channel.close()
    this.db.close()
  }
  #permit(b: Binding, kind: Permit['kind']) {
    const p = Object.freeze({ kind })
    this.#permits.set(p, b)
    return p
  }
  #check(session: Session) {
    const live = this.resolve()
    ensure(
      !session.signal.aborted &&
        live?.signal === session.signal &&
        live.email === session.email &&
        live.continuity === session.continuity &&
        live.verify === session.verify,
      'locked',
    )
  }
  #binding(p: Permit, kind: Permit['kind'] = 'handle') {
    const b = this.#permits.get(p)
    ensure(b && p.kind === kind, 'locked')
    this.#check(b.session)
    return b
  }
  #tx<T>(write: boolean, fn: (s: Stores) => Promise<T>, signal?: AbortSignal) {
    return transaction(
      this.db,
      write ? 'readwrite' : 'readonly',
      fn,
      signal
        ? AbortSignal.any([signal, this.#lifetime.signal])
        : this.#lifetime.signal,
    )
  }
  // Capture the root before a remote identity lookup. No IDB transaction
  // survives across the resolver or challenge callbacks.
  async prepare(resolveProfile?: () => Promise<void>) {
    const start = await this.#tx(false, epoch)
    await resolveProfile?.()
    const session = this.resolve()
    ensure(session && address(session.email), 'locked')
    const { signal, email, continuity } = session
    this.#check(session)
    const key = await sha(
      'inbox-intelligence/gmail/v1/' + location.origin + '\0' + email,
    )
    const generation = await this.#tx(
      false,
      async (s) => {
        ensure((await epoch(s)) === start, 'stale')
        const a: unknown = await request(s.control.get(key))
        if (a === undefined) {
          ensure((await request(s.entries.count(range(key)))) === 0)
          return null
        }
        account(a, key)
        return a.generation
      },
      signal,
    )
    this.#check(session)
    return this.#permit(
      {
        session: { email, signal, continuity, verify: session.verify },
        key,
        generation,
        epoch: start,
        signal,
        continuity,
      },
      'intent',
    )
  }
  async enrollment(intent: Permit) {
    const b = this.#binding(intent, 'intent')
    return this.#tx(
      false,
      async (s) => {
        ensure((await epoch(s)) === b.epoch, 'stale')
        if (!b.generation) return 'absent'
        const a = await load(s, b.key)
        ensure(a.generation === b.generation, 'stale')
        return this.now() >= a.expiresAt ? 'expired' : 'existing'
      },
      b.signal,
    )
  }
  status(p: Permit) {
    return this.#access(p, false, async (_, a) => ({
      expiresAt: a.expiresAt,
      limit: a.job.limit,
    }))
  }
  async enable(intent: Permit, confirm: 'enable' | 'replace', limit = 100) {
    const b = this.#binding(intent, 'intent')
    ensure(
      count(limit, 5000) &&
        limit > 0 &&
        confirm === (b.generation ? 'replace' : 'enable'),
    )
    const binding = await this.#tx(
      true,
      async (s) => {
        ensure((await epoch(s)) === b.epoch, 'stale')
        let nextEpoch = b.epoch
        if (b.generation) {
          ensure((await load(s, b.key)).generation === b.generation, 'stale')
          await request(s.entries.delete(range(b.key)))
          nextEpoch = await this.#rotate(s)
        } else
          ensure(
            (await request(s.control.get(b.key))) === undefined &&
              (await request(s.entries.count(range(b.key)))) === 0,
            'stale',
          )
        this.#check(b.session)
        const now = this.now()
        const a = {
          key: b.key,
          generation: crypto.randomUUID(),
          enabledAt: now,
          consentAt: now,
          expiresAt: now + windowMs,
          job: initial(limit, now),
        }
        account(a, b.key)
        await request(s.control.put(a))
        return {
          ...b,
          generation: a.generation,
          epoch: nextEpoch,
          continuity: true,
        }
      },
      b.signal,
    )
    if (b.generation) this.#notify()
    return this.#permit(binding, 'handle')
  }
  async open(intent: Permit) {
    const b = this.#binding(intent, 'intent')
    ensure(b.generation, 'locked')
    const verify = b.session.verify
    if (!verify) ensure(b.continuity === true, 'locked')
    // Keep this capability private until admission finishes. Only minimal
    // challenge pairs leave the transaction. Never await Gmail inside it.
    const binding: Binding = { ...b }
    const handle = this.#permit(binding, 'handle')
    if (verify) {
      const refs = await this.#access(handle, false, async (s, a) => {
        const refs: { id: string; internalMs: number }[] = []
        const bounds = range(a.key)
        ensure((await request(s.entries.count(bounds))) === a.job.selectedCount)
        // Stop at three indexed records. Avoid materializing the mailbox
        // before admission, including when pending rows sort first.
        return new Promise<typeof refs>((resolve, reject) => {
          const r = s.entries.openCursor(bounds)
          r.onerror = () => reject(new CacheError('unavailable'))
          r.onsuccess = () => {
            try {
              const cursor = r.result
              if (!cursor) return resolve(refs)
              const row: unknown = cursor.value
              entry(row, a)
              if (row.state === 'indexed')
                refs.push({ id: row.id, internalMs: row.internalMs })
              if (refs.length === 3) resolve(refs)
              else cursor.continue()
            } catch (e) {
              reject(e)
            }
          }
        })
      })
      if (refs.length)
        await verify(refs, () => this.#access(handle, false, async () => {}))
      else binding.emptyOnly = true
    }
    await this.summary(handle)
    return handle
  }
  async #access<T>(
    p: Permit,
    write: boolean,
    fn: (s: Stores, a: Account) => Promise<T>,
    fence?: Fence,
    /** False when a write does not change import progress. */
    touch = true,
  ) {
    const b = this.#binding(p)
    const { value, expires } = await this.#tx(
      write,
      async (s) => {
        ensure((await epoch(s)) === b.epoch, 'stale')
        const a = await load(s, b.key)
        ensure(a.generation === b.generation, 'stale')
        const now = this.now()
        ensure(now >= a.consentAt && now < a.expiresAt, 'locked')
        // A tab admitted without a challenge must verify again after
        // another writer supplies the first indexed message.
        if (b.emptyOnly)
          ensure(
            (await request(s.entries.index('byDate').count(range(a.key)))) ===
              0,
            'stale',
          )
        if (fence)
          ensure(
            a.job.jobId === fence.jobId && a.job.runId === fence.runId,
            'stale',
          )
        const result = await fn(s, a)
        this.#check(b.session)
        ensure(this.now() < a.expiresAt, 'locked')
        if (write) {
          if (touch) a.job.updatedAt = now
          account(a, b.key)
          await request(s.control.put(a))
        }
        return { value: result, expires: a.expiresAt }
      },
      b.signal,
    )
    this.#check(b.session)
    ensure(this.now() < expires, 'locked')
    return value
  }
  async summary(p: Permit) {
    return this.#access(p, false, async (s, a) => (await snapshot(s, a)).stats)
  }
  async lookup(p: Permit, message: string) {
    ensure(id(message))
    return this.#access(p, false, async (s, a) => {
      const row: unknown = await request(s.entries.get([a.key, message]))
      if (row === undefined) return null
      entry(row, a)
      return row
    })
  }
  async read(
    p: Permit,
    take = 100,
    before?: { internalMs: number; id: string },
  ) {
    ensure(
      count(take, 100) &&
        take > 0 &&
        (!before ||
          (id(before.id) && count(before.internalMs, 8640000000000000))),
    )
    return this.#access(p, false, async (s, a) => {
      const bounds = before
        ? IDBKeyRange.bound(
            [a.key],
            [a.key, before.internalMs, before.id],
            false,
            true,
          )
        : range(a.key)
      const index = s.entries.index('byDate')
      return new Promise<Entry[]>((resolve, reject) => {
        const rows: Entry[] = []
        const r = index.openCursor(bounds, 'prev')
        r.onerror = () => reject(new CacheError('unavailable'))
        r.onsuccess = () => {
          try {
            const c = r.result
            if (!c) return resolve(rows)
            const row: unknown = c.value
            entry(row, a)
            ensure(row.state === 'indexed')
            rows.push(row)
            if (rows.length === take) resolve(rows)
            else c.continue()
          } catch (e) {
            reject(e)
          }
        }
      })
    })
  }
  async renew(p: Permit, confirm: 'renew') {
    ensure(confirm === 'renew')
    await this.#access(
      p,
      true,
      async (_, a) => {
        a.consentAt = this.now()
        a.expiresAt = a.consentAt + windowMs
      },
      undefined,
      false,
    )
  }
  corrections(p: Permit): Promise<Correction[]> {
    return this.#access(p, false, async (_, a) => a.corrections ?? [])
  }
  /** Reads and writes in one transaction, so two tabs cannot lose a choice. */
  async correct(p: Permit, change: CorrectionChange | 'reset') {
    if (change !== 'reset' && !('remove' in change)) correction(change)
    return this.#access(
      p,
      true,
      async (_, a) => {
        const next =
          change === 'reset'
            ? []
            : changeCorrections(a.corrections ?? [], change)
        ensure(next.length <= maxCorrections, 'quota')
        if (next.length) a.corrections = next
        else delete a.corrections
        return next
      },
      undefined,
      false,
    )
  }
  async #rotate(s: Stores) {
    const value = crypto.randomUUID()
    await request(s.control.put({ key: 'root', epoch: value }))
    return value
  }
  #notify() {
    // Notifications cannot change the outcome of a completed purge.
    try {
      this.#channel.postMessage('invalidate')
    } catch {
      /* closed during commit */
    }
    try {
      this.invalidate()
    } catch {
      /* observers do not own transaction state */
    }
  }
  async cancel(p: Permit) {
    await this.#access(p, true, async (s, a) => {
      const { rows, stats } = await snapshot(s, a)
      const j = a.job
      ensure(!j.state.startsWith('completed') && j.state !== 'cancelled')
      for (const row of rows)
        if (row.state !== 'indexed')
          await request(s.entries.delete([a.key, row.id]))
      j.selectedCount = stats.indexed
      j.runId = null
      j.cursor = null
      j.seen = []
      j.listAttempts = 0
      j.reason = 'user'
      j.retryAfterMs = null
      j.state = 'cancelled'
    })
    this.#notify()
  }
  async clearCurrent(p: Permit) {
    const b = this.#binding(p)
    await this.#tx(
      true,
      async (s) => {
        ensure(
          (await epoch(s)) === b.epoch &&
            (await load(s, b.key)).generation === b.generation,
          'stale',
        )
        await request(s.entries.delete(range(b.key)))
        await request(s.control.delete(b.key))
        await this.#rotate(s)
      },
      b.signal,
    )
    this.#notify()
  }
  async clearAll(confirm: 'clear-all') {
    ensure(confirm === 'clear-all')
    await this.#tx(true, async (s) => {
      await request(s.entries.clear())
      await request(s.control.clear())
      await this.#rotate(s)
    })
    this.#notify()
  }
  async purgeExpired() {
    const removed = await this.#tx(true, async (s) => {
      await epoch(s)
      const controls: Account[] = await request(s.control.getAll())
      let removed = 0
      for (const a of controls) {
        if (a.key === 'root') continue
        // Leave corrupt accounts locked for explicit clear-all. Never let
        // one damaged partition prevent access to unrelated accounts.
        try {
          account(a, a.key)
        } catch {
          continue
        }
        if (this.now() < a.expiresAt) continue
        await request(s.entries.delete(range(a.key)))
        await request(s.control.delete(a.key))
        removed++
      }
      if (removed) await this.#rotate(s)
      return removed
    })
    if (removed) this.#notify()
    return removed
  }
  async withWriter(
    p: Permit,
    work: (writer: Writer) => Promise<void>,
    action: 'claim' | 'retry' = 'claim',
  ) {
    const b = this.#binding(p)
    await navigator.locks.request(
      databaseName + '/' + b.key,
      { ifAvailable: true },
      async (lock) => {
        ensure(lock, 'busy')
        const fence = await this.#access(p, true, async (s, a) => {
          const { stats, rows } = await snapshot(s, a)
          const j = a.job
          ensure(!j.retryAfterMs || j.retryAfterMs <= this.now(), 'busy')
          if (action === 'retry') {
            ensure(
              j.state === 'completedWithFailures' && j.reservations < 20000,
            )
            for (const row of rows) {
              if (row.state === 'failed' && recoverable(row.failure)) {
                await request(
                  s.entries.put({
                    partition: a.key,
                    id: row.id,
                    state: 'pending',
                    attempts: 0,
                  }),
                )
                stats.pending++
                stats.failed--
                stats.retryable--
              }
            }
            ensure(stats.pending > 0)
          } else
            ensure(
              [
                'preparing',
                'discovering',
                'importing',
                'paused',
                'interrupted',
                'recovering',
              ].includes(j.state) ||
                (j.state === 'failed' &&
                  !['invalidPage', 'budget'].includes(j.reason ?? '')),
            )
          // Taking the exclusive lock proves the previous writer is gone.
          // A final reserved attempt may have left the browser before a crash.
          for (const row of rows) {
            if (row.state === 'pending' && row.attempts === 3) {
              await request(
                s.entries.put({
                  ...row,
                  state: 'failed',
                  failure: 'uncertain',
                }),
              )
              stats.pending--
              stats.failed++
              stats.retryable++
            }
          }
          // An explicit claim starts a new round for a lost final list attempt.
          if (j.listAttempts === 3) j.listAttempts = 0
          j.runId = crypto.randomUUID()
          j.reason = null
          j.retryAfterMs = null
          advance(j, stats.pending, stats.failed)
          if (!j.runId) return null
          // Capture IDs during the validated recovery scan. Never expose
          // them through summary(), UI notifications or telemetry.
          const queue = rows
            .filter((row) =>
              action === 'retry'
                ? row.state === 'failed' && recoverable(row.failure)
                : row.state === 'pending' && row.attempts < 3,
            )
            .map((row) => row.id)
          ensure(queue.length === stats.pending)
          return {
            queue,
            job: j,
            history: a.history ?? null,
            retryable: stats.retryable,
            runId: j.runId,
            jobId: j.jobId,
            pending: stats.pending,
            failed: stats.failed,
          }
        })
        if (!fence) return
        const writer = this.#writer(p, fence)
        try {
          await work(writer.api)
        } finally {
          writer.release()
        }
      },
    )
  }
  /** Holds the same exclusive lock as an import. */
  async withRefresher<T>(p: Permit, work: (r: Refresher) => Promise<T>) {
    const b = this.#binding(p)
    return navigator.locks.request(
      databaseName + '/' + b.key,
      { ifAvailable: true },
      async (lock) => {
        ensure(lock, 'busy')
        const start = await this.#access(p, false, async (s, a) => {
          const { rows } = await snapshot(s, a)
          ensure(a.job.state.startsWith('completed'))
          return {
            rows: new Map(rows.map((row) => [row.id, known(row)])),
            history: a.history ?? null,
            limit: a.job.limit,
            jobId: a.job.jobId,
          }
        })
        let rows: ReadonlyMap<string, Known> = start.rows
        let held = true
        const refresher: Refresher = {
          history: start.history,
          limit: start.limit,
          rows: () => rows,
          save: async (batch) => {
            ensure(held, 'stale')
            const result = await this.#access(
              p,
              true,
              async (s, a) => {
                ensure(held && a.job.state.startsWith('completed'), 'stale')
                const next = plan(a, rows, batch)
                await Promise.all([
                  ...[...next.deletes].map((message) =>
                    request(s.entries.delete([a.key, message])),
                  ),
                  ...[...next.writes.values()].map((row) =>
                    request(s.entries.put(row)),
                  ),
                ])
                const failed = [...next.rows.values()].some(
                  (row) => row.internalMs === null,
                )
                a.job.state = failed ? 'completedWithFailures' : 'completed'
                if (!failed) {
                  a.job.reason = null
                  a.job.retryAfterMs = null
                }
                return next
              },
              { jobId: start.jobId, runId: null },
              false,
            )
            rows = result.rows
            refresher.history = batch.history
            // Same rule as an import: this exclusive writer supplied the rows.
            if (result.writes.size) this.#binding(p).emptyOnly = false
            return result.counts
          },
        }
        try {
          return await work(refresher)
        } finally {
          held = false
        }
      },
    )
  }
  #writer(
    p: Permit,
    f: Fence & {
      job: Job
      history: History | null
      retryable: number
      pending: number
      failed: number
      queue: string[]
    },
  ) {
    let held = true,
      busy = false
    let list: { cursor: string | null } | undefined
    let group: Reservation[] = []
    async function serial<T>(fn: () => Promise<T>) {
      ensure(held, 'stale')
      ensure(!busy, 'busy')
      busy = true
      try {
        return await fn()
      } finally {
        busy = false
      }
    }
    const update = async <T>(fn: (s: Stores, a: Account) => Promise<T>) => {
      const result = await this.#access(
        p,
        true,
        async (s, a) => {
          ensure(held, 'stale')
          const value = await fn(s, a)
          ensure(held, 'stale')
          return { value, job: a.job, history: a.history ?? null }
        },
        f,
      )
      f.job = result.job
      f.history = result.history
      return result.value
    }
    const api: Writer = {
      status: () => {
        ensure(held, 'stale')
        const {
          stop,
          limit,
          listAttempts,
          reservations,
          duplicates,
          retryAfterMs,
          reason,
          state,
          restarts,
          selectedCount,
          updatedAt,
        } = f.job
        return {
          stop,
          limit,
          listAttempts,
          reservations,
          duplicates,
          retryAfterMs,
          reason,
          state,
          restarts,
          updatedAt,
          history: f.history,
          discovered: selectedCount,
          pending: f.pending,
          failed: f.failed,
          retryable: f.retryable,
          indexed: selectedCount - f.pending - f.failed,
        }
      },
      pageFailure: (policy) =>
        serial(async () => {
          ensure(list)
          await update(async (_, a) => {
            const j = a.job
            if (policy === 'restart') {
              ensure(j.cursor && !j.restarts)
              j.restarts++
              j.cursor = null
              j.seen = []
              j.listAttempts = 0
            } else gate(j, policy)
          })
          list = undefined
        }),
      pending: () =>
        serial(async () => {
          ensure(!list && !group.length)
          return this.#access(p, false, async () => f.queue.slice(0, 4), f)
        }),
      reservePage: () =>
        serial(async () => {
          ensure(!list && !group.length)
          const cursor = await update(async (_, a) => {
            const j = a.job
            ensure(j.state === 'discovering' && j.listAttempts < 3)
            ready(j, this.now(), 1)
            j.reservations++
            j.listAttempts++
            return j.cursor
          })
          list = { cursor }
          return cursor
        }),
      page: (ids, next, baseline) =>
        serial(async () => {
          ensure(
            list && Array.isArray(ids) && (next === null || sized(next, 4096)),
          )
          ensure(
            ids.length <= 100 &&
              (baseline === undefined || historyId(baseline)),
          )
          const input = [...ids]
          const hash = next === null ? null : await sha(next)
          f.queue = await update(async (s, a) => {
            ensure(list && list.cursor === a.job.cursor, 'stale')
            const keys = await request(s.entries.getAllKeys(range(a.key), 5001))
            ensure(keys.length === a.job.selectedCount)
            if (baseline && !a.history && !keys.length)
              a.history = {
                id: baseline,
                state: 'ready',
                since: null,
                checkedAt: null,
                retryAfterMs: null,
              }
            const known = new Set(
              keys.map((k) => {
                ensure(Array.isArray(k) && id(k[1]))
                return k[1]
              }),
            )
            const rows = register(a, known, input, next, hash)
            // A synchronous add() failure must not orphan earlier request promises.
            await Promise.all(
              rows.map(async (row) => request(s.entries.add(row))),
            )
            advance(a.job, rows.length, f.failed)
            return rows.map((row) => row.id)
          })
          f.pending = f.queue.length
          list = undefined
        }),
      reserve: (ids) =>
        serial(async () => {
          ensure(
            Array.isArray(ids) &&
              !group.length &&
              !list &&
              ids.length > 0 &&
              ids.length <= 4 &&
              new Set(ids).size === ids.length &&
              ids.every(id),
          )
          const input = [...ids]
          group = await update(async (s, a) => {
            ensure(a.job.state === 'importing')
            ready(a.job, this.now(), input.length)
            const reservations: Reservation[] = []
            for (const message of input) {
              const row: unknown = await request(
                s.entries.get([a.key, message]),
              )
              entry(row, a)
              ensure(row.state === 'pending' && row.attempts < 3)
              row.attempts++
              a.job.reservations++
              await request(s.entries.put(row))
              reservations.push({ id: row.id, attempt: row.attempts })
            }
            return reservations
          })
          return group.map((r) => ({ ...r }))
        }),
      commit: (results, policy) =>
        serial(async () => {
          ensure(
            Array.isArray(results) &&
              group.length &&
              results.length === group.length,
          )
          let input: Outcome[]
          try {
            input = structuredClone(results)
          } catch {
            throw new CacheError('invalid')
          }
          const deferred = new Set<string>()
          let retryable = f.retryable
          const failed = await update(async (s, a) => {
            let failures = f.failed
            for (const [index, result] of input.entries()) {
              const r = group[index]
              ensure(
                r && r.id === result.id && r.attempt === result.attempt,
                'stale',
              )
              const row: unknown = await request(s.entries.get([a.key, r.id]))
              entry(row, a)
              const next = settle(a, row, result)
              if (next.state === 'indexed') ensure(next.fetchedAt <= this.now())
              if (next.state === 'pending') {
                ensure(policy && (policy.until !== null || policy.stop))
                deferred.add(r.id)
                continue
              }
              if (next.state === 'failed') {
                failures++
                if (recoverable(next.failure)) retryable++
              }
              await request(s.entries.put(next))
            }
            advance(a.job, f.pending - input.length + deferred.size, failures)
            if (policy && a.job.runId) gate(a.job, policy)
            else if (policy?.until && a.job.state === 'completedWithFailures') {
              a.job.retryAfterMs = policy.until
              a.job.reason = 'rate'
            }
            return failures
          })
          // Only the exclusive writer that just indexed its own first row
          // may continue an admission made without references.
          if (input.length - deferred.size > failed - f.failed)
            this.#binding(p).emptyOnly = false
          f.retryable = retryable
          f.failed = failed
          f.pending -= input.length - deferred.size
          const settled = new Set(group.map((r) => r.id))
          f.queue = f.queue.filter((k) => !settled.has(k) || deferred.has(k))
          group = []
        }),
      pause: (policy) =>
        serial(async () => {
          await update(async (_, a) => {
            if (policy) {
              ensure(policy.stop)
              gate(a.job, policy)
              return
            }
            a.job.state = 'paused'
            a.job.reason = a.job.retryAfterMs === null ? 'user' : 'rate'
            a.job.runId = null
          })
        }),
    }
    return {
      api,
      release: () => {
        held = false
      },
    }
  }
}

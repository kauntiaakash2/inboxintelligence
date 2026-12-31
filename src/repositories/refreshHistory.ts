import { GmailError } from '../services/gmailErrors'
import { abortableDelay } from './gmailEmailRepository'
import { GmailRequests, retryDelay, type RequestOptions } from './gmailRequests'
import type { History, Metadata } from './mailCache/contracts'
import type { MailCache, Permit, Refresher } from './mailCache/repository'
import type { Batch, Change } from './mailCache/refresh'

type Clock = {
  now: () => number
  elapsed: () => number
  sleep: typeof abortableDelay
  jitter: () => number
}
const system: Clock = {
  now: Date.now,
  elapsed: () => performance.now(),
  sleep: abortableDelay,
  jitter: Math.random,
}
export type RefreshResult = {
  /** 'recheck': nothing was lost, but a full comparison needs approval. */
  state: 'done' | 'stopped' | 'recheck'
  reason:
    'rate' | 'quota' | 'permission' | 'network' | 'response' | 'budget' | null
  retryAfterMs: number | null
  added: number
  updated: number
  removed: number
  /** IDs whose copies loaded before this refresh are now out of date. */
  touched: string[]
}
const lanes = 4
const group = 100
const maxRequests = 20000
class Budget extends Error {}

/**
 * Applies Gmail's changes to saved mail. Each page of changes and its marker
 * are saved together, so an interruption repeats work but never skips it.
 */
export function refreshHistory(
  cache: MailCache,
  permit: Permit,
  transport: RequestOptions,
  options: { signal: AbortSignal; recheck?: boolean },
  clock: Clock = system,
): Promise<RefreshResult> {
  const signal = AbortSignal.any([transport.signal, options.signal])
  const client = new GmailRequests({ ...transport, signal })
  const counts = { added: 0, updated: 0, removed: 0 }
  const touched = new Set<string>()
  let requests = 0
  let earliest = 0
  let stopped = false
  async function call<T>(send: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      // Every lane waits for the longest delay any of them was given.
      for (;;) {
        const wait = Math.ceil(earliest - clock.elapsed())
        if (wait <= 0) break
        await clock.sleep(wait, signal)
      }
      client.check()
      if (stopped) throw new GmailError('cancelled')
      if (++requests > maxRequests) throw new Budget()
      try {
        return await send()
      } catch (error) {
        if (!(error instanceof GmailError)) throw error
        const delay = retryDelay(error, attempt, clock.jitter())
        if (delay === null) throw error
        earliest = Math.max(earliest, clock.elapsed() + delay)
      }
    }
  }
  async function hydrate(message: string): Promise<Change> {
    try {
      const metadata: Metadata = await call(() => client.metadata(message))
      return {
        id: message,
        metadata: { ...metadata, fetchedAt: clock.now() },
      }
    } catch (error) {
      if (!(error instanceof GmailError)) throw error
      switch (error.code) {
        case 'missing':
        case 'excluded':
          return { id: message, removed: true }
        case 'malformed':
          return { id: message, failure: 'malformed' }
        case 'oversized':
          return { id: message, failure: 'tooLarge' }
        default:
          throw error
      }
    }
  }
  async function hydrateAll(ids: string[]) {
    const queue = [...ids]
    const changes: Change[] = []
    const results = await Promise.allSettled(
      Array.from({ length: lanes }, async () => {
        for (let next = queue.shift(); next; next = queue.shift())
          try {
            changes.push(await hydrate(next))
          } catch (error) {
            stopped = true
            queue.length = 0
            throw error
          }
      }),
    )
    // Prefer the real cause over siblings that stopped because of it.
    const errors = results.flatMap((r) =>
      r.status === 'rejected' ? [r.reason as unknown] : [],
    )
    client.check()
    if (errors.length)
      throw (
        errors.find(
          (e) => !(e instanceof GmailError && e.code === 'cancelled'),
        ) ?? errors[0]
      )
    return changes
  }
  async function save(r: Refresher, batch: Batch) {
    client.check()
    const saved = await r.save(batch)
    counts.added += saved.added
    counts.updated += saved.updated
    counts.removed += saved.removed
    for (const change of batch.changes)
      if (
        'removed' in change ||
        ('metadata' in change && r.rows().has(change.id))
      )
        touched.add(change.id)
  }
  const result = (
    state: RefreshResult['state'],
    reason: RefreshResult['reason'] = null,
    retryAfterMs: number | null = null,
  ): RefreshResult => ({
    state,
    reason,
    retryAfterMs,
    ...counts,
    touched: [...touched].sort(),
  })

  async function replay(r: Refresher, start: string) {
    let marker = start
    let cursor: string | undefined
    const seen = new Set<string>()
    for (;;) {
      const page = await call(() => client.historyPage(start, cursor))
      const saved = r.rows()
      const changes: Change[] = []
      const fetch: string[] = []
      for (const [message, touch] of page.touched) {
        if (touch === 'deleted') changes.push({ id: message, removed: true })
        // A label change on mail outside the import does not bring it in.
        else if (touch !== 'changed' || saved.has(message)) fetch.push(message)
      }
      changes.push(...(await hydrateAll(fetch)))
      if (page.marker && BigInt(page.marker) > BigInt(marker))
        marker = page.marker
      await save(r, {
        changes,
        history: {
          id: marker,
          state: 'ready',
          since: null,
          checkedAt:
            page.next === null ? clock.now() : (r.history?.checkedAt ?? null),
          retryAfterMs: null,
        },
      })
      if (page.next === null) return
      if (seen.has(page.next)) throw new GmailError('repeated_cursor')
      seen.add(page.next)
      cursor = page.next
    }
  }

  /** Compares everything. Absence from the listing is never proof of deletion. */
  async function recheck(r: Refresher) {
    if (r.history?.since == null) {
      const since = clock.now()
      const id = await call(() => client.position())
      await save(r, {
        changes: [],
        history: {
          id,
          state: 'recheck',
          since,
          checkedAt: r.history?.checkedAt ?? null,
          retryAfterMs: null,
        },
      })
    }
    const history = r.history as History & { id: string; since: number }
    const ids = new Set<string>()
    const seen = new Set<string>()
    let cursor: string | undefined
    let more = true
    while (more && ids.size < r.limit) {
      const size = Math.min(100, r.limit - ids.size)
      const page = await call(() => client.listPage(size, cursor))
      for (const message of page.ids) ids.add(message)
      more = page.next !== null
      if (page.next === null) break
      if (seen.has(page.next)) throw new GmailError('repeated_cursor')
      seen.add(page.next)
      cursor = page.next
    }
    for (const message of r.rows().keys()) ids.add(message)
    const todo = [...ids].filter(
      (message) => (r.rows().get(message)?.fetchedAt ?? -1) < history.since,
    )
    for (let at = 0; at < todo.length; at += group)
      await save(r, {
        changes: await hydrateAll(todo.slice(at, at + group)),
        history,
        anyAge: true,
      })
    await save(r, {
      changes: [],
      history: { ...history, state: 'ready', since: null },
      stop: more || ids.size > r.limit ? 'cap' : 'exhausted',
    })
    return history.id
  }

  client.check()
  return cache.withRefresher(permit, async (r) => {
    const summary = await cache.summary(permit)
    const until = Math.max(
      summary.retryAfterMs ?? 0,
      r.history?.retryAfterMs ?? 0,
    )
    if (until > clock.now()) return result('stopped', 'rate', until)
    const expired = async () => {
      await save(r, {
        changes: [],
        history: {
          id: null,
          state: 'recheck',
          since: null,
          checkedAt: r.history?.checkedAt ?? null,
          retryAfterMs: null,
        },
      })
      return result('recheck')
    }
    try {
      let start = r.history?.state === 'ready' ? r.history.id : null
      if (start === null) {
        if (!options.recheck)
          return r.history ? result('recheck') : await expired()
        start = await recheck(r)
      }
      try {
        await replay(r, start)
      } catch (error) {
        // Only the history request itself can report an expired marker.
        if (
          error instanceof GmailError &&
          (error.code === 'missing' || error.code === 'oversized')
        )
          return await expired()
        throw error
      }
      return result('done')
    } catch (error) {
      if (error instanceof Budget) return result('stopped', 'budget')
      if (
        !(error instanceof GmailError) ||
        error.code === 'unauthorized' ||
        error.code === 'cancelled'
      )
        throw error
      const wait = Math.max(
        error.retryAfterMs,
        error.code === 'rate_limited' ? 2000 : 0,
      )
      const retryAfterMs = wait
        ? Math.min(8640000000000000, clock.now() + Math.ceil(wait))
        : null
      if (retryAfterMs && r.history)
        await save(r, { changes: [], history: { ...r.history, retryAfterMs } })
      const reason =
        error.code === 'forbidden'
          ? error.dailyQuota
            ? 'quota'
            : 'permission'
          : retryAfterMs
            ? 'rate'
            : error.transient
              ? 'network'
              : 'response'
      return result('stopped', reason, retryAfterMs)
    }
  })
}

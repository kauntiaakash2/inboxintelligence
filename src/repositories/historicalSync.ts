import { GmailError } from '../services/gmailErrors'
import { GmailRequests, retryDelay, type RequestOptions } from './gmailRequests'
import { abortableDelay } from './gmailEmailRepository'
import type { MailCache, Permit, Writer } from './mailCache/repository'
import type { Gate, Outcome } from './mailCache/job'
import { CacheError, type Failure, type Metadata } from './mailCache/contracts'

type Status = ReturnType<Writer['status']>
export type Progress = Status & {
  recoveredInterruptedRun: boolean
  list: number
  metadata: number
  responses: number
  retries: number
  active: number
  peak: number
  discoveryMs: number
  metadataMs: number
  storageMs: number
  firstBatchMs: number | null
  elapsedMs: number
}
export type Committed = { id: string } & Metadata
export interface SyncOptions {
  signal: AbortSignal
  retryFailures?: boolean
  progress?: (event: Readonly<Progress>) => void
  /** Called only after the rows are durably saved. */
  committed?: (rows: Committed[]) => void
}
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
function terminal(error: GmailError): Failure {
  switch (error.code) {
    case 'excluded':
    case 'missing':
    case 'malformed':
      return error.code
    case 'oversized':
      return 'tooLarge'
    case 'timeout':
    case 'network':
      return 'network'
    default:
      return 'unavailable'
  }
}
// All lanes share one barrier. Never shorten a sibling's provider deadline.
function schedule(
  error: GmailError,
  attempt: number,
  clock: Clock,
  hold: (delay: number) => void,
): Gate {
  const automatic = retryDelay(error, attempt, clock.jitter())
  const delay =
    automatic ??
    Math.max(error.retryAfterMs, error.code === 'rate_limited' ? 2000 : 0)
  if (delay) hold(Math.ceil(delay))
  const until = delay
    ? Math.min(8640000000000000, clock.now() + Math.ceil(delay))
    : null
  if (error.code === 'forbidden')
    return { until, stop: error.dailyQuota ? 'quota' : 'permission' }
  if (automatic !== null) return { until }
  if (error.transient) return { until, stop: until ? 'rate' : 'network' }
  return { until, stop: 'invalidPage' }
}

export async function synchronize(
  cache: MailCache,
  permit: Permit,
  transport: RequestOptions,
  options: SyncOptions,
  clock: Clock = system,
) {
  const signal = AbortSignal.any([transport.signal, options.signal])
  // Deadlines persisted across reload use wall time. Within a run also
  // require elapsed time, even if the device clock jumps forward.
  let earliest = 0
  const hold = (delay: number) => {
    earliest = Math.max(earliest, clock.elapsed() + delay)
  }
  const start = performance.now()
  const metrics = {
    recoveredInterruptedRun: false,
    responses: 0,
    retries: 0,
    active: 0,
    peak: 0,
    discoveryMs: 0,
    metadataMs: 0,
    storageMs: 0,
    firstBatchMs: null as number | null,
  }
  const send = transport.fetch ?? fetch
  const client = new GmailRequests({
    ...transport,
    signal,
    fetch: async (...args) => {
      const response = await send(...args)
      metrics.responses++
      return response
    },
  })
  async function storage<T>(op: () => Promise<T>) {
    const t = performance.now()
    try {
      return await op()
    } finally {
      metrics.storageMs += performance.now() - t
    }
  }
  function publish(status: Status) {
    const event = Object.freeze({
      ...status,
      ...metrics,
      ...client.attempts,
      elapsedMs: performance.now() - start,
    })
    try {
      options.progress?.(event)
    } catch {
      /* An observer cannot own the writer. */
    }
    return event
  }
  client.check()
  const before = await storage(() => cache.summary(permit))
  function statusOf(s: typeof before): Status {
    const {
      limit,
      stop,
      reason,
      state,
      restarts,
      reservations,
      listAttempts,
      retryAfterMs,
      discovered,
      duplicates,
      pending,
      indexed,
      failed,
      retryable,
      updatedAt,
      history,
    } = s
    return {
      limit,
      stop,
      reason,
      state,
      restarts,
      reservations,
      listAttempts,
      retryAfterMs,
      discovered,
      duplicates,
      pending,
      indexed,
      failed,
      retryable,
      updatedAt,
      history,
    }
  }
  if (
    Math.max(before.retryAfterMs ?? 0, before.history?.retryAfterMs ?? 0) >
    clock.now()
  )
    return publish(statusOf(before))
  if (
    before.state === 'cancelled' ||
    (before.state.startsWith('completed') &&
      (!options.retryFailures || !before.retryable)) ||
    (before.state === 'failed' &&
      (before.reason === 'budget' || before.reason === 'invalidPage'))
  )
    return publish(statusOf(before))
  // Read before the first listing, so later refreshes replay every change made
  // during the import. Without one, the first refresh asks for a full recheck.
  let baseline: string | undefined
  async function mark() {
    try {
      baseline = await client.position()
    } catch (error) {
      if (!(error instanceof GmailError) || error.code !== 'malformed')
        throw error
    }
  }
  async function discover(w: Writer) {
    const cursor = await storage(w.reservePage)
    const { limit, discovered, listAttempts, restarts, history } = w.status()
    client.check()
    const t = performance.now()
    if (listAttempts > 1) metrics.retries++
    try {
      if (!history && !baseline && !discovered && cursor === null) await mark()
      const page = await client.listPage(
        Math.min(100, limit - discovered),
        cursor ?? undefined,
      )
      metrics.discoveryMs += performance.now() - t
      client.check()
      await storage(() => w.page(page.ids, page.next, baseline))
    } catch (error) {
      if (error instanceof CacheError && error.code === 'invalid') {
        await storage(() => w.pageFailure({ stop: 'invalidPage', until: null }))
        return
      }
      if (!(error instanceof GmailError)) throw error
      metrics.discoveryMs += performance.now() - t
      client.check()
      await storage(() =>
        w.pageFailure(
          error.code === 'invalid_cursor' && cursor && !restarts
            ? 'restart'
            : schedule(error, listAttempts, clock, hold),
        ),
      )
    }
  }
  async function hydrate(w: Writer) {
    const ids = await storage(w.pending)
    if (w.status().reservations + ids.length > 20000) {
      await storage(() =>
        w.pause({ stop: 'budget', until: w.status().retryAfterMs }),
      )
      return
    }
    const batch = await storage(() => w.reserve(ids))
    client.check()
    const gate: Gate = { until: null }
    const t = performance.now()
    const outcomes = await Promise.all(
      batch.map(async (r): Promise<Outcome> => {
        metrics.active++
        metrics.peak = Math.max(metrics.peak, metrics.active)

        try {
          client.check()
          if (r.attempt > 1) metrics.retries++
          const pending = client.metadata(r.id)
          publish(w.status())
          return { ...r, metadata: await pending }
        } catch (error) {
          if (!(error instanceof GmailError)) throw error
          if (error.code === 'unauthorized' || error.code === 'cancelled')
            throw error
          if (error.transient || error.code === 'forbidden') {
            const decision = schedule(error, r.attempt, clock, hold)
            if (decision.until)
              gate.until = Math.max(decision.until, gate.until ?? 0)
            if (decision.stop === 'permission' || decision.stop === 'quota')
              gate.stop = decision.stop
            else if (decision.stop === 'rate') gate.stop ??= 'rate'
            if (r.attempt < 3) return { ...r, defer: true }
          }
          return { ...r, failure: terminal(error) }
        } finally {
          metrics.active--
        }
      }),
    )
    metrics.metadataMs += performance.now() - t
    client.check()
    const previous = w.status().indexed
    await storage(() => w.commit(outcomes, gate))
    const saved = outcomes.flatMap((o) =>
      'metadata' in o ? [{ id: o.id, ...o.metadata }] : [],
    )
    try {
      if (saved.length) options.committed?.(saved)
    } catch {
      /* An observer cannot own the writer. */
    }
    if (metrics.firstBatchMs === null && w.status().indexed > previous)
      metrics.firstBatchMs = performance.now() - start
  }
  let last: Progress | undefined
  const claimStart = performance.now()
  await cache.withWriter(
    permit,
    async (w) => {
      metrics.storageMs += performance.now() - claimStart
      metrics.recoveredInterruptedRun = [
        'importing',
        'discovering',
        'recovering',
        'interrupted',
      ].includes(before.state)
      for (;;) {
        const status = w.status()
        last = publish(status)
        if (status.state !== 'discovering' && status.state !== 'importing')
          return
        try {
          client.check()
          if (status.reservations >= 20000) {
            await storage(() =>
              w.pause({ stop: 'budget', until: status.retryAfterMs }),
            )
            continue
          }
          if (status.retryAfterMs !== null) {
            const wait = Math.ceil(
              Math.max(
                status.retryAfterMs - clock.now(),
                earliest - clock.elapsed(),
              ),
            )
            if (wait > 0 && wait <= 30000) await clock.sleep(wait, signal)
            client.check()
            if (
              clock.now() < status.retryAfterMs ||
              clock.elapsed() < earliest
            ) {
              await storage(() => w.pause())
              continue
            }
          }
          if (status.pending) await hydrate(w)
          else await discover(w)
        } catch (error) {
          if (
            !options.signal.aborted ||
            transport.signal.aborted ||
            error instanceof CacheError
          )
            throw error
          await storage(() => w.pause())
          last = publish(w.status())
          return
        }
      }
    },
    options.retryFailures ? 'retry' : 'claim',
  )
  return last ?? publish(statusOf(await storage(() => cache.summary(permit))))
}

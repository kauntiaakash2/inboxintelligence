import { synchronize, type Progress } from '../repositories/historicalSync'
import { jsonResponse } from './googleFixtures'
import { webcrypto } from 'node:crypto'
import { it, expect, vi, beforeEach, afterEach } from 'vitest'
import { MailCache, type Writer } from '../repositories/mailCache/repository'
import {
  windowMs,
  type Account,
  type Entry,
} from '../repositories/mailCache/contracts'

// Unit port double for session and writer behavior. The browser suite owns
// assertions about IDB events, transactions, locks and real compound ranges.
const data = vi.hoisted(() => ({
  controls: new Map<string, unknown>(),
  entries: new Map<string, Entry>(),
}))
vi.mock('../repositories/mailCache/database', () => ({
  databaseName: 'synthetic',
  connect: async () => ({ close: vi.fn() }),
  request: async (value: unknown) => structuredClone(value),
  transaction: async (
    _db: unknown,
    _mode: string,
    fn: (stores: unknown) => Promise<unknown>,
  ) => {
    const { controls, entries } = data
    const rows = (key: string) =>
      [...entries.values()].filter((e) => e.partition === key)
    const save = (e: Entry) => {
      entries.set(e.partition + e.id, structuredClone(e))
    }
    return fn({
      control: {
        get: (k: string) => controls.get(k),
        getAll: () => [...controls.values()],
        put: (r: { key: string }) => {
          controls.set(r.key, structuredClone(r))
        },
        delete: (k: string) => controls.delete(k),
        clear: () => controls.clear(),
      },
      entries: {
        count: (k: string) => rows(k).length,
        getAll: rows,
        getAllKeys: (k: string) => rows(k).map((r) => [r.partition, r.id]),
        get: ([key, id]: string[]) => entries.get(String(key) + id),
        put: save,
        add: save,
        delete: (key: string | string[]) => {
          if (Array.isArray(key)) return entries.delete(key.join(''))
          for (const e of rows(key)) entries.delete(e.partition + e.id)
        },
        clear: () => entries.clear(),
      },
    })
  },
}))
let email: string
let clock: number
let controller: AbortController
let repo: MailCache
beforeEach(async () => {
  data.controls.clear()
  data.entries.clear()
  data.controls.set('root', { key: 'root', epoch: crypto.randomUUID() })
  controller = new AbortController()
  clock = 100
  email = 'a@example.invalid'
  vi.stubGlobal('crypto', webcrypto)
  vi.stubGlobal('navigator', {
    locks: {
      request: (_k: string, _o: unknown, f: (lock: object) => unknown) => f({}),
    },
  })
  vi.stubGlobal('IDBKeyRange', { bound: ([key]: string[]) => key })
  repo = await MailCache.create(
    () => ({ email, signal: controller.signal, continuity: true }),
    () => clock,
  )
})
afterEach(() => {
  repo.close()
  vi.unstubAllGlobals()
})
const metadata = () => ({
  subject: 'synthetic',
  senderAddress: '',
  senderName: 'Example',
  labels: [],
  internalMs: 1,
  fetchedAt: clock,
})
it('rejects forged or replayed intent, rotated session, expired and foreign capabilities', async () => {
  const i = await repo.prepare()
  await expect(repo.enable(i, 'enable', 5001)).rejects.toThrow('invalid')
  const h = await repo.enable(i, 'enable')
  await expect(repo.enable(i, 'enable')).rejects.toThrow('stale')
  await expect(repo.summary({ ...h })).rejects.toThrow('locked')
  email = 'b@example.invalid'
  await expect(repo.summary(h)).rejects.toThrow('locked')
  const b = await repo.enable(await repo.prepare(), 'enable')
  controller = new AbortController()
  await expect(repo.summary(b)).rejects.toThrow('locked')
  const fresh = await repo.open(await repo.prepare())
  clock += 1000
  await repo.renew(fresh, 'renew')
  clock += windowMs - 1
  expect(await repo.purgeExpired()).toBe(1)
  await expect(repo.summary(fresh)).rejects.toThrow('stale')
  const live = await repo.open(await repo.prepare())
  clock++
  await expect(repo.summary(live)).rejects.toThrow('locked')
  await repo.clearCurrent(live)
  expect(data.controls.size).toBe(1)
})
it('preserves exact metadata keys and counts across partial success, retry and account replacement', async () => {
  const h = await repo.enable(await repo.prepare(), 'enable')
  let leaked: Writer | undefined
  await repo.withWriter(h, async (w) => {
    leaked = w
    await w.reservePage()
    await w.page(['one', 'two', 'one'], 'next')
    const r = await w.reserve(['one', 'two'])
    await w.commit([
      { ...r[0]!, metadata: metadata() },
      { ...r[1]!, failure: 'network' },
    ])
    expect(await w.reservePage()).toBe('next')
    await w.page(['two'], null)
  })
  expect(await repo.summary(h)).toMatchObject({
    discovered: 2,
    duplicates: 2,
    pending: 0,
    failed: 1,
    indexed: 1,
  })
  await expect(leaked?.reservePage()).rejects.toThrow('stale')
  await repo.withWriter(
    h,
    async (w) => {
      const [r] = await w.reserve(['two'])
      await w.commit([{ ...r!, metadata: metadata() }])
    },
    'retry',
  )
  expect(await repo.summary(h)).toMatchObject({
    indexed: 2,
    failed: 0,
    reservations: 5,
  })
  expect(Object.keys((await repo.lookup(h, 'two'))!).sort()).toEqual(
    ['id', 'state', 'partition', ...Object.keys(metadata())].sort(),
  )
  const replacement = await repo.enable(await repo.prepare(), 'replace')
  expect(await repo.lookup(replacement, 'one')).toBeNull()
  await expect(repo.summary(h)).rejects.toThrow('stale')
  await repo.clearAll('clear-all')
  await expect(repo.summary(replacement)).rejects.toThrow('stale')
})
it('stops cancelled writers and preserves only settled successes', async () => {
  const h = await repo.enable(await repo.prepare(), 'enable')
  await repo.withWriter(h, async (w) => {
    await w.reservePage()
    await w.page(['a', 'b'], null)
    const [r] = await w.reserve(['a'])
    await w.commit([{ ...r!, metadata: metadata() }])
    await w.pause()
    await expect(w.reserve(['b'])).rejects.toThrow('stale')
  })
  await repo.cancel(h)
  expect(await repo.summary(h)).toMatchObject({
    state: 'cancelled',
    discovered: 1,
    indexed: 1,
  })
  await expect(repo.withWriter(h, async () => {})).rejects.toThrow('invalid')
})
it('bounds reservations and rejects invalidated job ownership', async () => {
  const h = await repo.enable(await repo.prepare(), 'enable')
  await repo.withWriter(h, async (w) => {
    await w.reservePage()
    await w.page(['x'], null)
    await expect(w.reserve(['x', 'x'])).rejects.toThrow('invalid')
    const a = [...data.controls.values()][1] as Account
    a.job.runId = crypto.randomUUID()
    await expect(w.reserve(['x'])).rejects.toThrow('stale')
  })
  for (let i = 0; i < 3; i++)
    await repo.withWriter(h, async (w) => {
      await w.reserve(['x'])
    })
  await repo.withWriter(h, async () => {
    throw Error('unexpected')
  })
  expect(await repo.lookup(h, 'x')).toMatchObject({
    state: 'failed',
    failure: 'uncertain',
    attempts: 3,
  })
})

// Compose the real storage writer and GET primitives with a synthetic clock.
function transport(send: typeof fetch) {
  const waits: number[] = []
  const auth = {
    getSnapshot: () => ({
      status: 'connected' as const,
      version: 1,
      message: '',
    }),
    getToken: () => 'synthetic',
    invalidate: () => controller.abort(),
  }
  let elapsed = 0
  const timer = {
    elapsed: () => elapsed,
    now: () => clock,
    jitter: () => 0,
    sleep: async (ms: number) => {
      elapsed += ms
      waits.push(ms)
      clock += ms
    },
  }
  const run = (
    h: Awaited<ReturnType<MailCache['enable']>>,
    retryFailures = false,
    progress?: (p: Progress) => void,
  ) =>
    synchronize(
      repo,
      h,
      {
        authorization: auth,
        signal: controller.signal,
        // Change tracking has its own tests. Count only listing and details.
        fetch: async (input, init) =>
          String(input).includes('/profile?')
            ? jsonResponse({ historyId: '1' })
            : send(input, init),
      },
      { signal: new AbortController().signal, retryFailures, progress },
      timer,
    )
  return { run, waits, timer }
}
function page(ids: string[], nextPageToken?: string) {
  return jsonResponse({ messages: ids.map((id) => ({ id })), nextPageToken })
}
function ok(id: string) {
  return jsonResponse({ id, internalDate: '100' })
}
beforeEach(() => {
  vi.spyOn(Date, 'now').mockImplementation(() => clock)
})
afterEach(() => {
  vi.restoreAllMocks()
})
it.each([0, 1, 4, 99, 100, 101, 4999, 5001])(
  'composes durable ordered pages for %i records',
  async (total) => {
    const limit = Math.min(5000, Math.max(1, total))
    const h = await repo.enable(await repo.prepare(), 'enable', limit)
    let n = 0
    const { run } = transport(async (url) => {
      const u = new URL(String(url))
      const id = u.pathname.split('/').at(-1)!
      if (id !== 'messages') return ok(id)
      const size = Number(u.searchParams.get('maxResults'))
      const ids = Array.from({ length: Math.min(total - n, size) }, () =>
        String(n++),
      )
      return page(ids, n < total ? String(n) : undefined)
    })
    const indexed = Math.min(total, limit)
    const result = await run(h)
    expect(result).toMatchObject({
      indexed,
      state: 'completed',
      pending: 0,
      failed: 0,
      list: Math.ceil(limit / 100),
      metadata: indexed,
      stop: total > limit ? 'cap' : 'exhausted',
    })
    // One extra response: the change marker read before the first page.
    expect(result.responses).toBe(result.reservations + 1)
  },
  30000,
)
it('separates permanent outcomes, retries transient rows only and preserves sibling commits', async () => {
  const h = await repo.enable(await repo.prepare(), 'enable')
  let tries = 0
  const { run, waits } = transport(async (url) => {
    const id = String(url).split('?')[0]!.split('/').at(-1)!
    switch (id) {
      case 'messages':
        return page(['a', 'b', 'c', 'd', 'e', 'f'])
      case 'a':
        return jsonResponse({}, 404)
      case 'b':
        return jsonResponse({ id, internalDate: '123', labelIds: ['TRASH'] })
      case 'c':
        return jsonResponse({ id, internalDate: '-1' })
      case 'd':
        if (++tries <= 3) throw Error('synthetic')
        return ok(id)
      case 'e':
        return jsonResponse({
          id,
          internalDate: '1',
          payload: { headers: [{ name: 'Subject', value: 's'.repeat(32769) }] },
        })
      default:
        return ok(id)
    }
  })
  expect(await run(h)).toMatchObject({
    indexed: 1,
    failed: 5,
    retryable: 1,
    reservations: 9,
    metadata: 8,
    responses: 7,
    retries: 2,
  })
  expect(waits).toEqual([1000, 2000])
  expect(await run(h, true)).toMatchObject({
    indexed: 2,
    failed: 4,
    retryable: 0,
    reservations: 10,
    metadata: 1,
    list: 0,
  })
})
it('shares a durable deadline across lanes and counts every retry', async () => {
  const h = await repo.enable(await repo.prepare(), 'enable')
  let calls = 0
  const { run, waits } = transport(async (url) => {
    const id = String(url).split('?')[0]!.split('/').at(-1)!
    if (id === 'messages') return page(['a', 'b', 'c', 'd', 'e'])
    if (++calls <= 2)
      return new Response('', {
        status: 429,
        headers: { 'Retry-After': String(calls * 4) },
      })
    expect(calls <= 4 || clock >= 8100).toBeTruthy()
    return ok(id)
  })
  expect(await run(h)).toMatchObject({
    indexed: 5,
    retries: 2,
    peak: 4,
    reservations: 8,
  })
  expect(waits).toEqual([8000])
})
it('honors last-attempt rate deadline even after completion with failures', async () => {
  const h = await repo.enable(await repo.prepare(), 'enable')
  let gets = 0
  const { run } = transport(async (url) =>
    String(url).includes('/messages?')
      ? page(['a'])
      : ++gets <= 3
        ? new Response('', { status: 429 })
        : ok('a'),
  )
  expect(await run(h)).toMatchObject({
    state: 'completedWithFailures',
    failed: 1,
    retryable: 1,
    reason: 'rate',
  })
  expect((await run(h, true)).metadata).toBe(0)
  clock += 2000
  expect((await run(h, true)).indexed).toBe(1)
})
it.each(['dailyLimitExceeded', 'insufficientPermissions'])(
  'stops an entire round on %s',
  async (reason) => {
    const h = await repo.enable(await repo.prepare(), 'enable')
    const { run } = transport(async (url) =>
      String(url).includes('/messages?')
        ? page(['a', 'b', 'c', 'd', 'e'])
        : jsonResponse({ error: { errors: [{ reason }] } }, 403),
    )
    expect(await run(h)).toMatchObject({
      state: 'failed',
      pending: 5,
      metadata: 4,
      reason: reason === 'dailyLimitExceeded' ? 'quota' : 'permission',
    })
  },
)
it('requires explicit resume after exhausted list retries and keeps request budget', async () => {
  const h = await repo.enable(await repo.prepare(), 'enable')
  let n = 0
  const { run, waits } = transport(async () =>
    ++n <= 3 ? jsonResponse({}, 503) : page([]),
  )
  expect(await run(h)).toMatchObject({
    state: 'failed',
    reason: 'network',
    reservations: 3,
  })
  expect(waits).toEqual([1000, 2000])
  expect(await run(h)).toMatchObject({
    state: 'completed',
    reservations: 4,
    list: 1,
  })
})
it('rejects nonadjacent cursor cycles and keeps last safe cursor', async () => {
  const h = await repo.enable(await repo.prepare(), 'enable')
  let n = 0
  const { run } = transport(async () => page([], ['A', 'B', 'A'][n++]))
  expect(await run(h)).toMatchObject({
    state: 'failed',
    reason: 'invalidPage',
    list: 3,
  })
  expect((await run(h)).list).toBe(0)
})
it('prevents dispatch on expired authorization during durable backoff', async () => {
  const h = await repo.enable(await repo.prepare(), 'enable')
  const { run, timer } = transport(async () => jsonResponse({}, 503))
  timer.sleep = async () => {
    controller.abort()
  }
  await expect(run(h)).rejects.toThrow()
  expect(
    (data.controls.get([...data.controls.keys()][1]!) as Account).job
      .reservations,
  ).toBe(1)
})
it('rejects expired retention at settlement', async () => {
  const h = await repo.enable(await repo.prepare(), 'enable')
  const { run } = transport(async () => {
    clock += windowMs
    return page(['one'])
  })
  await expect(run(h)).rejects.toThrow('locked')
  expect(data.entries.size).toBe(0)
})
it('consumes a lost reservation without inventing a network dispatch', async () => {
  const h = await repo.enable(await repo.prepare(), 'enable')
  await repo.withWriter(h, async (w) => {
    await w.reservePage()
  })
  const { run } = transport(async () => page([]))
  expect(await run(h)).toMatchObject({
    list: 1,
    reservations: 2,
    responses: 2,
    retries: 1,
  })
})
it('blocks a deferred discovery reservation after reload until explicitly eligible', async () => {
  const h = await repo.enable(await repo.prepare(), 'enable')
  let n = 0
  const { run } = transport(async () =>
    ++n === 1
      ? new Response('', { status: 429, headers: { 'Retry-After': '60' } })
      : page([]),
  )
  expect(await run(h)).toMatchObject({
    state: 'paused',
    retryAfterMs: 60100,
    list: 1,
  })
  const other = await repo.open(await repo.prepare())
  await expect(repo.withWriter(other, async () => {})).rejects.toThrow('busy')
  clock += 60000
  expect(await run(other)).toMatchObject({
    state: 'completed',
    reservations: 2,
    retries: 1,
  })
})
it('does not advance beyond the remaining budget or oversize provider pages', async () => {
  const h = await repo.enable(await repo.prepare(), 'enable', 1)
  const { run } = transport(async () => page(['a', 'b']))
  expect(await run(h)).toMatchObject({
    state: 'failed',
    reason: 'invalidPage',
    discovered: 0,
  })
  const next = await repo.enable(await repo.prepare(), 'replace')
  const a = [...data.controls.values()][1] as Account
  a.job.state = 'paused'
  a.job.reason = 'user'
  a.job.reservations = 19999
  expect(await run(next)).toMatchObject({
    reason: 'budget',
    pending: 2,
    reservations: 20000,
    metadata: 0,
  })
})
it('preserves durable progress at a crash after settlement and before the next page', async () => {
  const h = await repo.enable(await repo.prepare(), 'enable')
  await repo.withWriter(h, async (w) => {
    await w.reservePage()
    await w.page(['x'], 'next')
    const r = await w.reserve(['x'])
    await w.commit([{ ...r[0]!, metadata: metadata() }])
  })
  let cursor: string | null = null
  const { run } = transport(async (url) => {
    cursor = new URL(String(url)).searchParams.get('pageToken')
    return page([])
  })
  const seen: Progress[] = []
  expect(await run(h, false, (p) => seen.push(p))).toMatchObject({
    recoveredInterruptedRun: true,
    indexed: 1,
    metadata: 0,
    reservations: 3,
  })
  expect(cursor).toBe('next')
  expect(
    seen.every(
      (p) =>
        p.discovered === p.indexed + p.pending + p.failed && Object.isFrozen(p),
    ),
  ).toBe(true)
})

it.each([60000, -60000])(
  'does not shorten or indefinitely extend active cooldown after a %i ms wall jump',
  async (jump) => {
    const h = await repo.enable(await repo.prepare(), 'enable')
    clock = 100000
    let calls = 0,
      shifted = false
    const { run, waits } = transport(async () =>
      ++calls === 1
        ? new Response('', { status: 429, headers: { 'Retry-After': '8' } })
        : page([]),
    )
    const result = await run(h, false, (p) => {
      if (p.retryAfterMs && !shifted) {
        clock += jump
        shifted = true
      }
    })
    if (jump > 0) {
      expect(waits).toEqual([8000])
      expect(result.state).toBe('completed')
    } else {
      expect(waits).toEqual([])
      expect(result).toMatchObject({
        state: 'paused',
        reason: 'rate',
        list: 1,
        retryAfterMs: 108000,
      })
    }
  },
)
it('keeps the final provider deadline when a budget is exhausted during backoff', async () => {
  const h = await repo.enable(await repo.prepare(), 'enable')
  const a = [...data.controls.values()][1] as Account
  a.job.state = 'paused'
  a.job.reason = 'user'
  a.job.reservations = 19999
  const { run } = transport(
    async () =>
      new Response('', { status: 429, headers: { 'Retry-After': '5' } }),
  )
  expect(await run(h)).toMatchObject({
    state: 'failed',
    reason: 'budget',
    retryAfterMs: 5100,
    reservations: 20000,
  })
})

it.each([
  ['Thu, 01 Jan 1970 00:00:09 GMT', 8900],
  ['malformed', 1000],
  ['4', 4000],
] as const)(
  'enforces visible Retry-After %s across lanes',
  async (header, expected) => {
    const h = await repo.enable(await repo.prepare(), 'enable')
    let n = 0
    const { run, waits } = transport(async (url) => {
      if (String(url).includes('/messages?')) return page(['one', 'two'])
      if (++n <= 2)
        return new Response('', {
          status: 429,
          headers: { 'Retry-After': n === 1 ? header : '1' },
        })
      return ok(n === 3 ? 'one' : 'two')
    })
    expect(await run(h)).toMatchObject({
      indexed: 2,
      reservations: 5,
      retries: 2,
    })
    expect(waits).toEqual([expected])
  },
)
it('stops on pre-consent clock rollback and preserves the recorded deadline', async () => {
  clock = 60000
  const h = await repo.enable(await repo.prepare(), 'enable')
  const { run } = transport(async () => new Response('', { status: 429 }))
  await expect(
    run(h, false, (p) => {
      if (p.retryAfterMs) clock = 10
    }),
  ).rejects.toThrow('locked')
  clock = 60000
  expect(await repo.summary(h)).toMatchObject({
    reservations: 1,
    retryAfterMs: 61000,
  })
})
it('expires recovery authorization while waiting and never dispatches the pending retry', async () => {
  const h = await repo.enable(await repo.prepare(), 'enable')
  await repo.withWriter(h, async (w) => {
    await w.reservePage()
    await w.page(['x'], null)
  })
  const { run, timer } = transport(
    async () => new Response('', { status: 429 }),
  )
  timer.sleep = async () => {
    clock += windowMs
  }
  await expect(run(h)).rejects.toThrow('locked')
  expect([...data.entries.values()][0]).toMatchObject({
    state: 'pending',
    attempts: 1,
  })
})

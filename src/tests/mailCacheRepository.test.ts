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

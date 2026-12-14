import { test, expect, type Page } from '@playwright/test'
import type {
  MailCache,
  Permit,
  Writer,
} from '../src/repositories/mailCache/repository'
import type { Metadata } from '../src/repositories/mailCache/contracts'
declare global {
  interface Window {
    cache: MailCache
    handle: Permit
    controller: AbortController
    now: number
    start: (name?: string, limit?: number) => Promise<void>
    metadata: (i: number) => Metadata
    seed: (size: number) => Promise<void>
    code: (p: Promise<unknown>) => Promise<string>
    db: () => Promise<IDBDatabase>
    notices: number
    release: () => void
    writer: Writer
  }
}
const modulePath = '/src/repositories/mailCache/repository.ts'
async function setup(page: Page) {
  await page.goto('/')
  await page.evaluate(async (path) => {
    const { MailCache } = await import(path)
    window.now = 1000000
    window.notices = 0
    window.code = async (p) => {
      try {
        await p
        return 'ok'
      } catch (e) {
        return e && typeof e === 'object' && 'code' in e
          ? String(e.code)
          : 'unexpected'
      }
    }
    window.db = () =>
      new Promise((resolve, reject) => {
        const r = indexedDB.open('inbox-intelligence-mail')
        r.onsuccess = () => resolve(r.result)
        r.onerror = () => reject()
      })
    window.start = async (name = 'A', limit = 100) => {
      window.controller?.abort()
      window.cache?.close()
      window.controller = new AbortController()
      const session = {
        email: name + '@example.invalid',
        signal: window.controller.signal,
        continuity: true,
      }
      window.cache = await MailCache.create(
        () => session,
        () => window.now,
        () => window.notices++,
      )
      const i = await window.cache.prepare()
      window.handle = await window.cache.enable(i, 'enable', limit)
    }
    window.metadata = (i) => ({
      senderName: 'Synthetic',
      senderAddress: '',
      internalMs: i,
      subject: 'Fixture ' + i,
      labels: ['INBOX'],
      fetchedAt: window.now,
    })
    window.seed = async (size) =>
      window.cache.withWriter(window.handle, async (w) => {
        for (let start = 0; start < size; start += 100) {
          const ids = Array.from(
            { length: Math.min(size - start, 100) },
            (_, i) => 'm' + (i + start),
          )
          await w.reservePage()
          await w.page(ids, start + 100 < size ? 'next' + start : null)
          for (let j = 0; j < ids.length; j += 4) {
            const group = await w.reserve(ids.slice(j, j + 4))
            await w.commit(
              group.map((r) => ({
                ...r,
                metadata: window.metadata(Number(r.id.slice(1))),
              })),
            )
          }
        }
      })
  }, modulePath)
}
async function reopen(page: Page, name = 'A') {
  await page.evaluate(
    async ({ name, path }) => {
      const { MailCache } = await import(path)
      window.controller = new AbortController()
      const session = {
        email: name + '@example.invalid',
        signal: window.controller.signal,
        continuity: true,
      }
      window.cache = await MailCache.create(
        () => session,
        () => window.now,
        () => window.notices++,
      )
      window.handle = await window.cache.open(await window.cache.prepare())
    },
    { name, path: modulePath },
  )
}
test.beforeEach(async ({ page }) => setup(page))
test('native schema, 5000 committed rows, pagination, reload and isolation', async ({
  page,
}) => {
  test.setTimeout(180000)
  const result = await page.evaluate(async () => {
    const t = performance.now()
    await window.start('A', 5000)
    await window.seed(5000)
    const end = performance.now()
    const stats = await window.cache.summary(window.handle)
    const batch = await window.cache.read(window.handle)
    const next = await window.cache.read(window.handle, 2, {
      internalMs: 4900,
      id: 'm4900',
    })
    const db = await window.db()
    const store = db.transaction('entries').objectStore('entries')
    const schema = [
      db.version,
      Array.from(db.objectStoreNames),
      store.keyPath,
      store.index('byDate').keyPath,
    ]
    db.close()
    return {
      ms: end - t,
      stats,
      schema,
      ids: [batch.length, batch[0]?.id, next[0]?.id],
    }
  })
  console.log('Synthetic 5000 enrollment + ingestion ms', Math.round(result.ms))
  expect(result.schema).toEqual([
    1,
    ['control', 'entries'],
    ['partition', 'id'],
    ['partition', 'internalMs', 'id'],
  ])
  expect(result.ids).toEqual([100, 'm4999', 'm4899'])
  expect(result.stats).toMatchObject({
    discovered: 5000,
    indexed: 5000,
    pending: 0,
    failed: 0,
    reservations: 5050,
    state: 'completed',
  })
  await page.reload()
  await setup(page)
  await reopen(page)
  expect(
    await page.evaluate(async () => {
      const a = window.handle
      const n = (await window.cache.summary(a)).indexed
      await window.start('B')
      const before = await window.cache.lookup(window.handle, 'm0')
      await window.cache.withWriter(window.handle, async (w) => {
        await w.reservePage()
        await w.page(['m0'], null)
        const [r] = await w.reserve(['m0'])
        await w.commit([{ ...r!, metadata: window.metadata(8000) }])
      })
      return [n, before, await window.code(window.cache.read(a))]
    }),
  ).toEqual([5000, null, 'locked'])
  await reopen(page)
  expect(
    await page.evaluate(
      async () =>
        (await window.cache.lookup(window.handle, 'm0'))?.state === 'indexed' &&
        (await window.cache.read(window.handle))[0]?.id,
    ),
  ).toBe('m4999')
})
test('rollback of partial settlement, duplicate discovery, failure and recovery', async ({
  page,
}) => {
  expect(
    await page.evaluate(async () => {
      await window.start()
      const { cache: c, handle: h } = window
      const codes: string[] = []
      await c.withWriter(h, async (w) => {
        window.writer = w
        codes.push(await window.code(w.page(['a'], null)))
        await w.reservePage()
        await w.page(['a', 'a', 'b'], 'page2')
        const group = await w.reserve(['a', 'b'])
        codes.push(
          await window.code(
            w.commit(
              group.map((r, i) => ({
                ...r,
                metadata: i
                  ? { ...window.metadata(i), body: 'blocked' }
                  : window.metadata(i),
              })),
            ),
          ),
        )
        codes.push((await c.lookup(h, 'a'))!.state)
        await w.pause()
      })
      codes.push(await window.code(window.writer.reservePage()))
      await c.withWriter(h, async (w) => {
        const group = await w.reserve(['a', 'b'])
        await w.commit([
          { ...group[0]!, metadata: window.metadata(2) },
          { ...group[1]!, failure: 'missing' },
        ])
        codes.push((await w.reservePage())!)
        codes.push(await window.code(w.page(['a'], 'page2')))
        await w.page(['a'], null)
      })
      return { codes, stats: await c.summary(h) }
    }),
  ).toMatchObject({
    codes: ['invalid', 'invalid', 'pending', 'stale', 'page2', 'invalid'],
    stats: {
      state: 'completedWithFailures',
      indexed: 1,
      failed: 1,
      pending: 0,
      discovered: 2,
      duplicates: 2,
    },
  })
})
test('intent binding, renewal, expiry, disconnect lock and unauthorized clear-all', async ({
  page,
}) => {
  expect(
    await page.evaluate(async (path) => {
      const { MailCache } = await import(path)
      await window.start()
      await window.seed(1)
      const { cache: c, handle: h } = window
      const session = {
        email: 'A@example.invalid',
        signal: new AbortController().signal,
        continuity: false,
      }
      const unverified = await MailCache.create(
        () => session,
        () => window.now,
      )
      const codes = [
        await window.code(unverified.open(await unverified.prepare())),
        await window.code(c.read({ ...h })),
      ]
      window.now += 86400000
      await c.renew(h, 'renew')
      window.now += 29 * 86400000
      codes.push(await window.code(c.read(h)))
      window.now += 86400000
      codes.push(
        await window.code(c.read(h)),
        await window.code(c.renew(h, 'renew')),
        String(await c.purgeExpired()),
      )
      window.controller.abort()
      codes.push(await window.code(c.read(h)))
      const locked = await MailCache.create(() => null)
      codes.push(
        await window.code(locked.prepare()),
        await window.code(locked.clearAll('clear-all')),
      )
      return codes
    }, modulePath),
  ).toEqual([
    'locked',
    'locked',
    'ok',
    'locked',
    'locked',
    '1',
    'locked',
    'locked',
    'ok',
  ])
})
test('two tabs serialize writers, fence deletion, replacement and obsolete intents', async ({
  page,
  context,
}) => {
  await page.evaluate(() => window.start())
  const other = await context.newPage()
  await setup(other)
  await reopen(other)
  const active = page.evaluate(() =>
    window.code(
      window.cache.withWriter(window.handle, async (w) => {
        await w.reservePage()
        await w.page(['a'], null)
        const [r] = await w.reserve(['a'])
        await new Promise<void>((resolve) => (window.release = resolve))
        await w.commit([{ ...r!, metadata: window.metadata(1) }])
      }),
    ),
  )
  await page.waitForFunction(() => !!window.release)
  expect(
    await other.evaluate(() =>
      window.code(window.cache.withWriter(window.handle, async () => {})),
    ),
  ).toBe('busy')
  await other.evaluate(async () => {
    const { cache: c, handle: h } = window
    await c.clearCurrent(h)
    const next = await c.enable(await c.prepare(), 'enable')
    window.handle = await c.enable(await c.prepare(), 'replace')
    if ((await window.code(c.read(next))) !== 'stale')
      throw Error('obsolete generation')
  })
  await page.waitForFunction(() => window.notices > 0)
  await page.evaluate(() => window.release())
  expect(await active).toBe('stale')
  expect(
    await other.evaluate(async () => {
      const { cache: c, handle: h } = window
      const empty = (await c.summary(h)).discovered
      const i = await c.prepare()
      await c.clearAll('clear-all')
      return [
        empty,
        await window.code(c.enable(i, 'replace')),
        await window.code(c.read(h)),
      ]
    }),
  ).toEqual([0, 'stale', 'stale'])
})
test('aborted page, quota fault and failed deletion leave committed state intact', async ({
  page,
}) => {
  expect(
    await page.evaluate(async () => {
      await window.start()
      const { cache: c, handle: h } = window
      const original = IDBObjectStore.prototype.put
      const codes: string[] = []
      await c.withWriter(h, async (w) => {
        await w.reservePage()
        IDBObjectStore.prototype.put = function (...args) {
          if (this.name === 'control')
            throw new DOMException('synthetic', 'QuotaExceededError')
          return original.apply(this, args)
        }
        try {
          codes.push(await window.code(w.page(['a'], null)))
        } finally {
          IDBObjectStore.prototype.put = original
        }
        codes.push(String((await c.summary(h)).discovered))
        await w.page(['a'], null)
        const [r] = await w.reserve(['a'])
        await w.commit([{ ...r!, metadata: window.metadata(1) }])
      })
      IDBObjectStore.prototype.put = function (...args) {
        const req = original.apply(this, args)
        req.addEventListener('success', () => this.transaction.abort())
        return req
      }
      try {
        codes.push(await window.code(c.clearCurrent(h)))
      } finally {
        IDBObjectStore.prototype.put = original
      }
      codes.push(String((await c.summary(h)).indexed))
      await c.clearCurrent(h)
      codes.push(await window.code(c.summary(h)))
      return codes
    }),
  ).toEqual(['quota', '0', 'aborted', '1', 'stale'])
})
test('tab termination releases lock, final reservation becomes uncertain, explicit retry settles once', async ({
  page,
  context,
}) => {
  await page.evaluate(async () => {
    await window.start()
    await window.cache.withWriter(window.handle, async (w) => {
      await w.reservePage()
      await w.page(['a'], null)
      await w.reserve(['a'])
    })
    await window.cache.withWriter(window.handle, async (w) => {
      await w.reserve(['a'])
    })
  })
  const other = await context.newPage()
  await setup(other)
  await reopen(other)
  await page.evaluate(() => {
    void window.cache.withWriter(window.handle, async (w) => {
      await w.reserve(['a'])
      await new Promise<void>((resolve) => (window.release = resolve))
    })
  })
  await page.waitForFunction(() => !!window.release)
  await page.close()
  // Target closure and browser lock-manager cleanup are asynchronous.
  await expect
    .poll(() =>
      other.evaluate(async () =>
        (await navigator.locks.query()).held?.some((l) =>
          l.name?.startsWith('inbox-intelligence-mail/'),
        ),
      ),
    )
    .toBe(false)
  expect(
    await other.evaluate(async () => {
      const { cache: c, handle: h } = window
      await c.withWriter(h, async () => {
        throw Error('unexpected dispatch')
      })
      const row = await c.lookup(h, 'a')
      await c.withWriter(
        h,
        async (w) => {
          const [r] = await w.reserve(['a'])
          await w.commit([{ ...r!, metadata: window.metadata(1) }])
        },
        'retry',
      )
      return [
        row?.state === 'failed' && row.failure,
        (await c.summary(h)).indexed,
      ]
    }),
  ).toEqual(['uncertain', 1])
})
test('writer cancellation fences late settlement and disconnect preserves locked records', async ({
  page,
}) => {
  expect(
    await page.evaluate(async () => {
      await window.start()
      const { cache: c, handle: h } = window
      const result = await window.code(
        c.withWriter(h, async (w) => {
          await w.reservePage()
          await w.page(['a', 'b'], null)
          const [a] = await w.reserve(['a'])
          await w.commit([{ ...a!, metadata: window.metadata(1) }])
          const [b] = await w.reserve(['b'])
          await c.cancel(h)
          await w.commit([{ ...b!, metadata: window.metadata(2) }])
        }),
      )
      window.controller.abort()
      return [result, await window.code(c.read(h))]
    }),
  ).toEqual(['stale', 'locked'])
  await reopen(page)
  expect(
    await page.evaluate(() => window.cache.summary(window.handle)),
  ).toMatchObject({ state: 'cancelled', indexed: 1, discovered: 1 })
})
test('open denial, blocked request, missing capabilities and unknown schema fail closed', async ({
  page,
}) => {
  expect(
    await page.evaluate(async (path) => {
      const { MailCache } = await import(path)
      const create = () => window.code(MailCache.create(() => null))
      const codes = []
      const open = IDBFactory.prototype.open
      IDBFactory.prototype.open = () => {
        throw new DOMException('blocked', 'SecurityError')
      }
      codes.push(await create())
      IDBFactory.prototype.open = function () {
        const r = new EventTarget() as IDBOpenDBRequest
        queueMicrotask(() =>
          r.onblocked?.call(r, new IDBVersionChangeEvent('blocked')),
        )
        return r
      }
      codes.push(await create())
      IDBFactory.prototype.open = open
      Object.defineProperty(navigator, 'locks', {
        configurable: true,
        value: undefined,
      })
      codes.push(await create())
      Reflect.deleteProperty(navigator, 'locks')
      await window.start()
      const cache = window.cache
      await new Promise<void>((resolve, reject) => {
        const r = indexedDB.open('inbox-intelligence-mail', 2)
        r.onerror = () => reject()
        r.onsuccess = () => {
          r.result.close()
          resolve()
        }
      })
      codes.push(
        await window.code(cache.summary(window.handle)),
        await create(),
      )
      return codes
    }, modulePath),
  ).toEqual(['unavailable', 'blocked', 'unavailable', 'locked', 'upgrade'])
})
test('corrupt rows and missing controls deny restore without automatic replacement', async ({
  page,
}) => {
  expect(
    await page.evaluate(async () => {
      await window.start()
      await window.seed(1)
      const { cache: c, handle: h } = window
      const row = await c.lookup(h, 'm0')
      const db = await window.db()
      const write = (fn: (tx: IDBTransaction) => void) =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(['entries', 'control'], 'readwrite')
          tx.oncomplete = () => resolve()
          tx.onabort = () => reject()
          fn(tx)
        })
      await write((tx) =>
        tx.objectStore('entries').put({ ...row, subject: 123 }),
      )
      const codes = [
        await window.code(c.open(await c.prepare())),
        await window.code(c.lookup(h, 'm0')),
      ]
      await write((tx) =>
        tx
          .objectStore('control')
          .put({ key: row!.partition, generation: 'broken' }),
      )
      codes.push(await window.code(c.prepare()))
      await write((tx) => tx.objectStore('control').delete(row!.partition))
      codes.push(await window.code(c.prepare()), await window.code(c.read(h)))
      await write((tx) => tx.objectStore('control').delete('root'))
      codes.push(await window.code(c.prepare()))
      db.close()
      return codes
    }),
  ).toEqual(['invalid', 'invalid', 'invalid', 'invalid', 'stale', 'invalid'])
})
test('ordered deletion after an active write and invalidation during read', async ({
  page,
}) => {
  expect(
    await page.evaluate(async () => {
      await window.start()
      const { cache: c, handle: h } = window
      const codes: string[] = []
      await c.withWriter(h, async (w) => {
        await w.reservePage()
        await w.page(['a'], null)
        const [r] = await w.reserve(['a'])
        const write = w.commit([{ ...r!, metadata: window.metadata(1) }])
        const clear = c.clearCurrent(h)
        codes.push(await window.code(write), await window.code(clear))
      })
      const fresh = await c.enable(await c.prepare(), 'enable')
      codes.push(String((await c.summary(fresh)).discovered))
      const read = c.read(fresh)
      window.controller.abort()
      codes.push(await window.code(read))
      return codes
    }),
  ).toEqual(['ok', 'ok', '0', 'locked'])
})
test('full discovery replay across reload skips indexed IDs and preserves capped coverage', async ({
  page,
}) => {
  await page.evaluate(async () => {
    await window.start('A', 2)
    await window.cache.withWriter(window.handle, async (w) => {
      await w.reservePage()
      await w.page(['a'], 'p2')
      const [r] = await w.reserve(['a'])
      await w.commit([{ ...r!, metadata: window.metadata(1) }])
    })
  })
  await setup(page)
  await reopen(page)
  expect(
    await page.evaluate(async () => {
      const { cache: c, handle: h } = window
      const cursors: string[] = []
      await c.withWriter(h, async (w) => {
        cursors.push(String(await w.reservePage()))
        await w.page(['a'], 'p3')
        cursors.push(String(await w.reservePage()))
        await w.page(['b'], 'p4')
        const [r] = await w.reserve(['b'])
        const results = [{ ...r!, metadata: window.metadata(1) }]
        await w.commit(results)
        cursors.push(await window.code(w.commit(results)))
      })
      const first = await c.read(h, 1)
      const second = await c.read(h, 1, { internalMs: 1, id: 'b' })
      return {
        cursors,
        stats: await c.summary(h),
        ids: [first[0]?.id, second[0]?.id],
      }
    }),
  ).toMatchObject({
    cursors: ['p2', 'p3', 'invalid'],
    stats: {
      indexed: 2,
      duplicates: 1,
      discovered: 2,
      stop: 'cap',
      reservations: 5,
    },
    ids: ['b', 'a'],
  })
})
test('database deletion closes connections and prior handles cannot restore records', async ({
  page,
}) => {
  expect(
    await page.evaluate(async () => {
      await window.start()
      await window.seed(1)
      const { cache: c, handle: h } = window
      await new Promise<void>((resolve, reject) => {
        const r = indexedDB.deleteDatabase('inbox-intelligence-mail')
        r.onsuccess = () => resolve()
        r.onerror = () => reject()
      })
      const code = await window.code(c.read(h))
      await window.start()
      return [code, (await window.cache.summary(window.handle)).discovered]
    }),
  ).toEqual(['locked', 0])
})
test('aborted initial upgrade leaves no partial schema, then fresh creation succeeds', async ({
  page,
}) => {
  expect(
    await page.evaluate(async (path) => {
      const { MailCache } = await import(path)
      const original = IDBDatabase.prototype.createObjectStore
      IDBDatabase.prototype.createObjectStore = function (...args) {
        const store = original.apply(this, args)
        if (store.name === 'entries')
          queueMicrotask(() => store.transaction.abort())
        return store
      }
      const code = await window.code(MailCache.create(() => null))
      IDBDatabase.prototype.createObjectStore = original
      await window.start()
      return [code, (await window.cache.summary(window.handle)).state]
    }, modulePath),
  ).toEqual(['aborted', 'preparing'])
})
test('resume finds pending IDs without retained state, recovers four at a time and skips settled rows', async ({
  page,
}) => {
  await page.evaluate(async () => {
    await window.start()
    await window.cache.withWriter(window.handle, async (w) => {
      await w.reservePage()
      await w.page(['a', 'b', 'c', 'd', 'e', 'f'], null)
      const [r] = await w.reserve(['a'])
      await w.commit([{ ...r!, metadata: window.metadata(1) }])
      await w.reserve(['b'])
    })
  })
  await setup(page)
  await reopen(page)
  expect(
    await page.evaluate(async () => {
      const { cache: c, handle: h } = window
      const sizes: number[] = []
      await c.withWriter(h, async (w) => {
        for (let i = 0; i < 2; i++) {
          const ids = await w.pending()
          sizes.push(ids.length)
          const reserved = await w.reserve(ids)
          await w.commit(
            reserved.map((r) => ({ ...r, metadata: window.metadata(2) })),
          )
        }
      })
      return { sizes, stats: await c.summary(h) }
    }),
  ).toMatchObject({
    sizes: [4, 1],
    stats: { indexed: 6, pending: 0, reservations: 8, state: 'completed' },
  })
})

test('a missed invalidation cannot unlock stale reads or delayed settlement after replacement', async ({
  page,
  context,
}) => {
  await page.evaluate(async () => {
    await window.start()
    await window.cache.withWriter(window.handle, async (w) => {
      await w.reservePage()
      await w.page(['x', 'y'], null)
      const r = await w.reserve(['x'])
      await w.commit([{ ...r[0]!, metadata: window.metadata(1) }])
    })
  })
  const reader = await context.newPage()
  await setup(reader)
  await reader.evaluate(() => {
    window.BroadcastChannel = class extends BroadcastChannel {
      override set onmessage(_handler: ((e: MessageEvent) => void) | null) {
        void _handler
      }
    }
  })
  await reopen(reader)
  const delayed = page.evaluate(async () =>
    window.code(
      window.cache.withWriter(window.handle, async (w) => {
        const r = await w.reserve(['y'])
        await new Promise<void>((resolve) => (window.release = resolve))
        await w.commit([{ ...r[0]!, metadata: window.metadata(2) }])
      }),
    ),
  )
  await page.waitForFunction(() => !!window.release)
  expect(
    await reader.evaluate(
      async () => (await window.cache.read(window.handle)).length,
    ),
  ).toBe(1)
  await page.evaluate(async () => {
    window.handle = await window.cache.enable(
      await window.cache.prepare(),
      'replace',
    )
    window.release()
  })
  expect(await delayed).toBe('stale')
  expect(
    await reader.evaluate(async () => [
      window.notices,
      await window.code(window.cache.read(window.handle)),
      await window.code(window.cache.summary(window.handle)),
    ]),
  ).toEqual([0, 'stale', 'stale'])
  expect(
    await page.evaluate(
      async () => (await window.cache.summary(window.handle)).discovered,
    ),
  ).toBe(0)
})

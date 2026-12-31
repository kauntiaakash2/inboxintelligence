import { test, expect, type Page } from '@playwright/test'
import { mockGoogle } from './fixtures/google'
import type { GmailCacheBridge } from '../src/repositories/gmailCacheBridge'
import type { GmailAuthorization } from '../src/services/gmailAuthorization'
import type { Progress } from '../src/repositories/historicalSync'

declare global {
  interface Window {
    historical: Awaited<ReturnType<GmailCacheBridge['importSession']>>
    owner: GmailAuthorization
    stopImport: AbortController
    runImport: (retry?: boolean) => Promise<Progress>
  }
}
async function boot(
  page: Page,
  action: 'enable' | 'restore' | 'replace' = 'enable',
  limit = 5000,
) {
  await page.goto('/app')
  return page.evaluate(
    async ({ auth, bridge, action, limit }) => {
      const { GmailAuthorization } = await import(auth)
      const { GmailCacheBridge } = await import(bridge)
      window.owner = new GmailAuthorization({ clientId: 'synthetic' })
      await window.owner.prepare()
      window.owner.authorize()
      const start = performance.now()
      window.historical = await new GmailCacheBridge(
        window.owner,
      ).importSession(action, new AbortController().signal, limit)
      window.stopImport = new AbortController()
      window.runImport = (retry = false) =>
        window.historical.run({
          signal: window.stopImport.signal,
          retryFailures: retry,
        })
      return performance.now() - start
    },
    {
      auth: '/src/services/gmailAuthorization.ts',
      bridge: '/src/repositories/gmailCacheBridge.ts',
      action,
      limit,
    },
  )
}
type Reply = {
  json: unknown
  status?: number
  headers?: Record<string, string>
}
async function fixture(
  page: Page,
  total: number,
  override?: (id: string, n: number) => Promise<Reply | undefined>,
) {
  await mockGoogle(page)
  const counts = { identity: 0, marker: 0, list: 0, metadata: 0, unexpected: 0 }
  await page.route('https://gmail.googleapis.com/**', async (route) => {
    const url = new URL(route.request().url())
    const params = url.searchParams
    const id = url.pathname.split('/').at(-1)!
    if (
      route.request().method() !== 'GET' ||
      (id !== 'profile' &&
        id !== 'messages' &&
        params.get('format') !== 'METADATA')
    ) {
      counts.unexpected++
      return route.abort()
    }
    if (id === 'profile' && params.get('fields') === 'historyId') {
      counts.marker++
      return route.fulfill({ json: { historyId: '1' } })
    }
    if (id === 'profile') {
      counts.identity++
      return route.fulfill({
        json: { emailAddress: 'owner@example.invalid' },
      })
    }
    if (params.get('fields') === 'id,internalDate') {
      counts.identity++
      return route.fulfill({ json: { id, internalDate: '123' } })
    }
    const list = id === 'messages'
    const attempt = list ? ++counts.list : ++counts.metadata
    const result = await override?.(id, attempt)
    if (result) return route.fulfill(result)
    if (list) {
      const offset = Number(params.get('pageToken') ?? 0)
      const end = Math.min(total, offset + Number(params.get('maxResults')))
      return route.fulfill({
        json: {
          messages: Array.from({ length: end - offset }, (_, i) => ({
            id: 'm' + (offset + i),
          })),
          nextPageToken: end < total ? String(end) : undefined,
        },
      })
    }
    return route.fulfill({
      json: {
        id,
        internalDate: '123',
        labelIds: ['UNREAD', 'unknown-canary'],
        snippet: 'snippet-canary',
        payload: {
          body: { data: 'body-canary' },
          headers: [{ name: 'Subject', value: 'Synthetic' }],
        },
      },
    })
  })
  return counts
}
test('5,000 intercepted messages through native fetch and durable settlement', async ({
  page,
}) => {
  test.setTimeout(240000)
  const counts = await fixture(page, 5000)
  const identityMs = await boot(page)
  const result = await page.evaluate(() => window.runImport())
  expect(counts).toEqual({
    identity: 1,
    marker: 1,
    list: 50,
    metadata: 5000,
    unexpected: 0,
  })
  expect(result).toMatchObject({
    state: 'completed',
    stop: 'exhausted',
    indexed: 5000,
    pending: 0,
    failed: 0,
    peak: 4,
    metadata: 5000,
    list: 50,
    responses: 5051,
    reservations: 5050,
    retries: 0,
    duplicates: 0,
  })
  const payload = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const r = indexedDB.open('inbox-intelligence-mail')
      r.onsuccess = () => resolve(r.result)
    })
    const values = await Promise.all(
      ['entries', 'control'].map(
        (name) =>
          new Promise<unknown[]>((resolve) => {
            const r = db.transaction(name).objectStore(name).getAll()
            r.onsuccess = () => resolve(r.result)
          }),
      ),
    )
    db.close()
    const json = JSON.stringify(values)
    return {
      bytes: new TextEncoder().encode(json).length,
      clean:
        !/canary|browser-test-token|owner@|snippet|attachment|payload|html/i.test(
          json,
        ),
    }
  })
  expect(payload.clean).toBe(true)
  console.log('Synthetic historical import', {
    identityMs,
    ...result,
    ...payload,
  })
})

test('one controlled cursor restart retains successes and deduplicates replay', async ({
  page,
}) => {
  const pages = [
    { messages: [{ id: 'a' }, { id: 'a' }], nextPageToken: 'p' },
    null,
    { messages: [{ id: 'a' }], nextPageToken: 'p' },
    { nextPageToken: 'q' },
    { messages: [{ id: 'b' }], nextPageToken: 'tail' },
  ]
  const counts = await fixture(page, 0, async (id, n) => {
    if (id !== 'messages') return
    return pages[n - 1]
      ? { json: pages[n - 1] }
      : {
          status: 400,
          json: { error: { errors: [{ reason: 'invalidPageToken' }] } },
        }
  })
  await boot(page, 'enable', 2)
  expect(await page.evaluate(() => window.runImport())).toMatchObject({
    restarts: 1,
    duplicates: 2,
    indexed: 2,
    stop: 'cap',
    reservations: 7,
  })
  expect(counts.metadata).toBe(2)
})
test('one long cooldown blocks all lanes after reload while siblings commit', async ({
  page,
}) => {
  const counts = await fixture(page, 6, async (id) =>
    id === 'm0'
      ? {
          status: 429,
          headers: {
            'retry-after': '120',
            'Access-Control-Expose-Headers': 'Retry-After',
          },
          json: {},
        }
      : undefined,
  )
  await boot(page)
  const initial = await page.evaluate(() => window.runImport())
  expect(initial).toMatchObject({
    state: 'paused',
    reason: 'rate',
    pending: 3,
    indexed: 3,
    metadata: 4,
  })
  await boot(page, 'restore')
  expect(await page.evaluate(() => window.runImport())).toMatchObject({
    retryAfterMs: initial.retryAfterMs,
    metadata: 0,
    list: 0,
  })
  expect(counts).toMatchObject({ metadata: 4, list: 1, identity: 3 })
})
test('empty-reference restore after interrupted first group, lock contention and cancellation', async ({
  page,
  context,
}) => {
  let release!: () => void
  const hold = new Promise<void>((r) => (release = r))
  const counts = await fixture(page, 6, async (id) => {
    if (id !== 'messages') await hold
    return undefined
  })
  await boot(page)
  const running = page.evaluate(() => window.runImport()).catch(() => null)
  await expect.poll(() => counts.metadata).toBe(4)
  const other = await context.newPage()
  const second = await fixture(other, 6)
  await boot(other, 'restore')
  expect(
    await other.evaluate(() => window.runImport().catch((e) => e.code)),
  ).toBe('busy')
  await page.close()
  release()
  await running
  await expect
    .poll(() =>
      other.evaluate(async () =>
        (await navigator.locks.query()).held?.some((l) =>
          l.name?.startsWith('inbox-intelligence-mail/'),
        ),
      ),
    )
    .toBe(false)
  const resumed = await other.evaluate(() => window.runImport())
  console.log('Synthetic takeover ms', resumed.elapsedMs)
  expect(resumed).toMatchObject({
    indexed: 6,
    pending: 0,
    reservations: 11,
    recoveredInterruptedRun: true,
    list: 0,
    metadata: 6,
    retries: 4,
  })
  expect(second.list).toBe(0)
})
test('pause during discovery and explicit cancel preserve only committed data', async ({
  page,
}) => {
  let release!: () => void
  const hold = new Promise<void>((r) => (release = r))
  const counts = await fixture(page, 6, async () => {
    await hold
    return undefined
  })
  await boot(page)
  const running = page.evaluate(() => window.runImport())
  await expect.poll(() => counts.list).toBe(1)
  await page.evaluate(() => window.stopImport.abort())
  release()
  expect(await running).toMatchObject({
    state: 'paused',
    discovered: 0,
    reservations: 1,
  })
  await page.evaluate(() => window.historical.cancel())
  expect(await page.evaluate(() => window.historical.summary())).toMatchObject({
    state: 'cancelled',
    indexed: 0,
  })
})
for (const fault of ['rotation', 'deletion', 'replacement', 'quota'] as const) {
  test(
    fault + ' during hydration cannot publish late metadata',
    async ({ page, context }) => {
      let release!: () => void
      const hold = new Promise<void>((r) => (release = r))
      const counts = await fixture(page, 2, async (id) => {
        if (id !== 'messages') await hold
        return undefined
      })
      await boot(page)
      const run = page.evaluate(() => window.runImport().catch((e) => e.code))
      await expect.poll(() => counts.metadata).toBe(2)
      const other = await context.newPage()
      await fixture(other, 2)
      if (fault === 'rotation')
        await page.evaluate(async () => {
          await window.owner.disconnect()
          await window.owner.prepare()
          window.owner.authorize()
        })
      if (fault === 'replacement') await boot(other, 'replace')
      if (fault === 'deletion')
        await page.evaluate(async (path) => {
          const { MailCache } = await import(path)
          const c = await MailCache.create(() => null)
          await c.clearAll('clear-all')
          c.close()
        }, '/src/repositories/mailCache/repository.ts')
      if (fault === 'quota')
        await page.evaluate(() => {
          const put = IDBObjectStore.prototype.put
          IDBObjectStore.prototype.put = function (value, key) {
            if (value.state === 'indexed' && value.id === 'm1')
              throw new DOMException('', 'QuotaExceededError')
            return put.call(this, value, key)
          }
        })
      release()
      expect(await run).toBe(
        {
          quota: 'quota',
          rotation: 'cancelled',
          deletion: 'stale',
          replacement: 'stale',
        }[fault],
      )
      if (fault !== 'replacement')
        await boot(other, fault === 'deletion' ? 'enable' : 'restore')
      expect(
        await other.evaluate(() => window.historical.summary()),
      ).toMatchObject({
        indexed: 0,
        pending: fault === 'quota' || fault === 'rotation' ? 2 : 0,
      })
    },
  )
}
test('interrupted page transaction cannot move the cursor past rolled-back work', async ({
  page,
}) => {
  const counts = await fixture(page, 4)
  await boot(page)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.name))
  const failure = await page.evaluate(async () => {
    const add = IDBObjectStore.prototype.add
    IDBObjectStore.prototype.add = function (value, key) {
      if (value.id === 'm1') this.transaction.abort()
      return add.call(this, value, key)
    }
    return window.runImport().catch((e) => e.code)
  })
  expect(['aborted', 'unavailable']).toContain(failure)
  await boot(page, 'restore')
  expect(await page.evaluate(() => window.historical.summary())).toMatchObject({
    discovered: 0,
    reservations: 1,
  })
  expect(await page.evaluate(() => window.runImport())).toMatchObject({
    indexed: 4,
    reservations: 6,
    recoveredInterruptedRun: true,
  })
  expect(counts).toMatchObject({ list: 2, metadata: 4 })
  expect(errors).toEqual([])
})

// Fail at the real transaction complete event, before the repository publishes
// success. Closing the admission simulates losing the caller at that boundary.
test('repeated interruption across committed page, reservation and settlement with mixed large fields', async ({
  page,
}) => {
  test.setTimeout(120000)
  const total = 1000
  const seen = new Set<string>()
  let repeats = 0
  const counts = await fixture(page, total, async (id) => {
    if (id === 'messages') return
    if (seen.has(id)) repeats++
    seen.add(id)
    const i = Number(id.slice(1))
    const subject =
      i === 997
        ? 'x'.repeat(32769)
        : i % 10 === 0
          ? '₹'.repeat(10922) + 'ab'
          : i % 5 === 0
            ? '中文 नमस्ते '.repeat(100)
            : 'Fixture'
    const name =
      i === 998 ? 'a'.repeat(1025) : i % 4 === 0 ? 'é'.repeat(512) : 'Person'
    return {
      json: {
        id,
        internalDate: '123',
        snippet: 'snippet-canary',
        diagnostic: 'private-canary',
        payload: {
          body: { data: 'body-canary' },
          parts: [{ attachmentId: 'attachment-canary' }],
          headers: [
            { name: 'From', value: name + ' <fixture@example.invalid>' },
            { name: 'Subject', value: subject },
            { name: 'X-Private', value: 'header-canary' },
          ],
        },
      },
    }
  })
  const leaks: string[] = []
  page.on('console', (m) => {
    if (
      /canary|browser-test-token|owner@|fixture@|gmail.googleapis.com/i.test(
        m.text(),
      )
    )
      leaks.push(m.type())
  })
  await boot(page, 'enable', total)
  const admission: number[] = []
  for (const [target, expected] of [
    [1, 0],
    [103, 100],
    [107, 100],
    [212, 204],
  ] as const) {
    const stopped = await page.evaluate(async (target) => {
      const original = IDBObjectStore.prototype.put
      let published = 0
      const stop = new WeakSet<IDBTransaction>()
      const transaction = IDBDatabase.prototype.transaction
      IDBDatabase.prototype.transaction = function (...args) {
        const tx = transaction.apply(this, args)
        tx.addEventListener('complete', () => {
          if (stop.has(tx)) window.historical.close()
        })
        return tx
      }
      let settling = false
      IDBObjectStore.prototype.put = function (value, key) {
        if (value.state === 'indexed') settling = true
        if (
          value.job?.reservations === target &&
          (target !== 103 || value.job.selectedCount === 200) &&
          (target !== 212 || settling)
        ) {
          stop.add(this.transaction)
        }
        if (value.job) settling = false
        return original.call(this, value, key)
      }
      const error = await window.historical
        .run({
          signal: window.stopImport.signal,
          progress: (p) => {
            published = p.indexed
          },
        })
        .then(
          () => 'unexpected',
          (e) => e.code,
        )
      return { error, published }
    }, target)
    expect(stopped.error).toBe('locked')
    admission.push(await boot(page, 'restore'))
    const status = await page.evaluate(() => window.historical.summary())
    expect(status.reservations).toBe(target)
    expect(status.indexed).toBe(expected)
    expect(status.discovered).toBe(
      status.indexed + status.pending + status.failed,
    )
    if (target === 212) expect(stopped.published).toBeLessThan(expected)
  }
  const { result, transactions } = await page.evaluate(async () => {
    const original = IDBDatabase.prototype.transaction
    const times: number[] = []
    IDBDatabase.prototype.transaction = function (...args) {
      const start = performance.now()
      const tx = original.apply(this, args)
      if (tx.mode === 'readwrite')
        tx.addEventListener('complete', () =>
          times.push(performance.now() - start),
        )
      return tx
    }
    const result = await window.runImport()
    IDBDatabase.prototype.transaction = original
    times.sort((a, b) => a - b)
    return {
      result,
      transactions: {
        writes: times.length,
        median: times[Math.floor(times.length / 2)],
        p95: times[Math.floor(times.length * 0.95)],
      },
    }
  })
  const measurements = await page.evaluate(async (path) => {
    const { GmailCacheBridge } = await import(path)
    const t = performance.now()
    const reader = await new GmailCacheBridge(window.owner).connect(
      'restore',
      new AbortController().signal,
    )
    const start = performance.now()
    await reader.summary()
    const validated = performance.now()
    const slice = await reader.read(100)
    const end = performance.now()
    const db = await new Promise<IDBDatabase>((resolve) => {
      const req = indexedDB.open('inbox-intelligence-mail')
      req.onsuccess = () => resolve(req.result)
    })
    const [entries = [], control = []] = await Promise.all(
      ['entries', 'control'].map(
        (name) =>
          new Promise<Record<string, unknown>[]>((resolve) => {
            const r = db.transaction(name).objectStore(name).getAll()
            r.onsuccess = () => resolve(r.result)
          }),
      ),
    )
    db.close()
    const ids = new Set(entries.map((r) => r.id))
    const text = JSON.stringify({ entries, control })
    const fields =
      'fetchedAt,id,internalMs,labels,partition,senderAddress,senderName,state,subject'
    return {
      restoreMs: start - t,
      summaryMs: validated - start,
      readMs: end - validated,
      take: slice.length,
      bytes: new TextEncoder().encode(text).length,
      unique: ids.size,
      exact: entries.every(
        (r, i) =>
          ids.has('m' + i) &&
          Object.keys(r).sort().join(',') ===
            (r.state === 'indexed'
              ? fields
              : 'attempts,failure,id,partition,state'),
      ),
      clean:
        !/canary|browser-test-token|owner@|snippet|attachment|payload|html/i.test(
          text,
        ),
      failures: entries
        .filter((r) => r.state === 'failed')
        .map((r) => r.failure),
    }
  }, '/src/repositories/gmailCacheBridge.ts')
  console.log('Recovery workload', {
    admission,
    measurements,
    counts,
    result,
    transactions,
  })
  expect(measurements).toMatchObject({
    take: 100,
    unique: 1000,
    exact: true,
    clean: true,
    failures: ['tooLarge', 'tooLarge'],
  })
  expect(leaks).toEqual([])
  expect(repeats).toBe(0)
  expect(counts).toMatchObject({ metadata: 1000, list: 10, unexpected: 0 })
  expect(result).toMatchObject({
    indexed: 998,
    failed: 2,
    pending: 0,
    retryable: 0,
    reservations: 1015,
    stop: 'exhausted',
  })
})

test('CORS-hidden delay uses local policy, then cancellation during the wait fences dispatch', async ({
  page,
}) => {
  const counts = await fixture(page, 5, async (id) =>
    id === 'm0'
      ? { status: 429, headers: { 'Retry-After': '90' }, json: {} }
      : undefined,
  )
  await boot(page)
  const result = await page.evaluate(async () => {
    let remaining = 0
    const summary = await window.historical.run({
      signal: window.stopImport.signal,
      progress: (p) => {
        if (p.retryAfterMs && p.state === 'importing') {
          remaining = p.retryAfterMs - Date.now()
          queueMicrotask(() => window.stopImport.abort())
        }
      },
    })
    await window.historical.cancel()
    return { remaining, summary, cancelled: await window.historical.summary() }
  })
  expect(result.remaining).toBeGreaterThan(0)
  expect(result.remaining).toBeLessThanOrEqual(1250)
  expect(result.summary).toMatchObject({
    state: 'paused',
    indexed: 3,
    pending: 2,
    reason: 'rate',
  })
  expect(result.cancelled).toMatchObject({
    state: 'cancelled',
    indexed: 3,
    discovered: 3,
    pending: 0,
  })
  expect(counts.metadata).toBe(4)
})
test('stale 401 during resumed discovery cannot invalidate a rotated grant', async ({
  page,
}) => {
  let release!: () => void
  const hold = new Promise<void>((r) => (release = r))
  const counts = await fixture(page, 102, async (id, n) => {
    if (id === 'messages' && n === 2) {
      await hold
      return { json: {}, status: 401 }
    }
  })
  await boot(page)
  const run = page.evaluate(() => window.runImport().catch((e) => e.code))
  await expect.poll(() => counts.list).toBe(2)
  await page.evaluate(async () => {
    await window.owner.disconnect()
    await window.owner.prepare()
    window.owner.authorize()
  })
  release()
  expect(await run).toBe('cancelled')
  expect(await page.evaluate(() => window.owner.getSnapshot().status)).toBe(
    'connected',
  )
  await boot(page, 'restore')
  expect(await page.evaluate(() => window.runImport())).toMatchObject({
    indexed: 102,
    metadata: 2,
    retries: 1,
    list: 1,
    reservations: 105,
  })
})

test('lost session after a successful batch response rolls back settlement and replays only pending work', async ({
  page,
}) => {
  const counts = await fixture(page, 9)
  await boot(page)
  const code = await page.evaluate(async () => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (row, key) {
      if (row.state === 'indexed' && row.id === 'm4') window.historical.close()
      return put.call(this, row, key)
    }
    return window.runImport().catch((e) => e.code)
  })
  expect(code).toBe('locked')
  await boot(page, 'restore')
  expect(await page.evaluate(() => window.historical.summary())).toMatchObject({
    indexed: 4,
    pending: 5,
    reservations: 9,
  })
  expect(await page.evaluate(() => window.runImport())).toMatchObject({
    indexed: 9,
    metadata: 5,
    reservations: 14,
    retries: 4,
  })
  expect(counts).toMatchObject({ list: 1, metadata: 13, unexpected: 0 })
})

test('workspace admission shares a single challenge across import, reads and renewal, then closes both paths', async ({
  page,
}) => {
  const counts = await fixture(page, 2)
  await boot(page)
  const result = await page.evaluate(async (path) => {
    window.historical.close()
    const { GmailCacheBridge } = (await import(
      path
    )) as typeof import('../src/repositories/gmailCacheBridge')
    const bridge = new GmailCacheBridge(window.owner)
    const view = await bridge.workspace('restore', window.stopImport.signal)
    const running = view.run({ signal: window.stopImport.signal })
    await view.read()
    await running
    await view.renew()
    const indexed = (await view.summary()).indexed
    const rows = (await view.read()).length
    view.close()
    const closed = await Promise.allSettled([
      view.read(),
      view.run({ signal: window.stopImport.signal }),
    ])
    return { indexed, rows, closed: closed.map((s) => s.status) }
  }, '/src/repositories/gmailCacheBridge.ts')
  expect(result).toEqual({
    indexed: 2,
    rows: 2,
    closed: ['rejected', 'rejected'],
  })
  expect(counts.identity).toBe(2)
})

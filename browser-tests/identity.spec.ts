import { expect, test, type Page } from '@playwright/test'
import type { GmailAuthorization } from '../src/services/gmailAuthorization'
import type { GmailCacheBridge } from '../src/repositories/gmailCacheBridge'
import { mockGoogle } from './fixtures/google'

declare global {
  interface Window {
    bridge: GmailCacheBridge
    grant: GmailAuthorization
    authorize: () => Promise<void>
    identityAction: (
      action: 'enable' | 'restore' | 'replace',
    ) => Promise<string>
    view: Awaited<ReturnType<GmailCacheBridge['connect']>>
    control: AbortController
    sample: (action: 'fill' | 'replace' | 'delete' | 'clear') => Promise<void>
  }
}
async function boot(page: Page) {
  await mockGoogle(page)
  await page.goto('/app')
  await page.evaluate(
    async (paths) => {
      const { GmailAuthorization } = await import(paths.auth)
      const { GmailCacheBridge } = await import(paths.bridge)
      const { MailCache } = await import(paths.store)
      window.grant = new GmailAuthorization({ clientId: 'synthetic' })
      window.authorize = async () => {
        await window.grant.prepare()
        window.grant.authorize()
      }
      await window.authorize()
      window.bridge = new GmailCacheBridge(window.grant)
      window.control = new AbortController()
      window.identityAction = async (action) => {
        try {
          window.view = await window.bridge.connect(
            action,
            window.control.signal,
          )
          return 'ok'
        } catch (e) {
          return e && typeof e === 'object' && 'code' in e
            ? String(e.code)
            : 'unexpected'
        }
      }
      window.sample = async (action) => {
        const session = {
          email: 'identity-canary@example.invalid',
          signal: new AbortController().signal,
          continuity: true,
        }
        const cache = await MailCache.create(() => session)
        try {
          if (action === 'clear') return await cache.clearAll('clear-all')
          const i = await cache.prepare()
          if (action === 'replace') {
            await cache.enable(i, 'replace')
            return
          }
          const h = await cache.open(i)
          if (action === 'delete') return await cache.clearCurrent(h)
          await cache.withWriter(
            h,
            async (
              w: import('../src/repositories/mailCache/repository').Writer,
            ) => {
              await w.reservePage()
              const ids = ['d', 'b', 'c', 'a']
              await w.page(ids, null)
              const group = await w.reserve(ids)
              await w.commit(
                group.map((r) => ({
                  ...r,
                  metadata: {
                    subject: 'synthetic',
                    internalMs: 123,
                    senderName: 'Fixture',
                    senderAddress: '',
                    labels: [],
                    fetchedAt: Date.now(),
                  },
                })),
              )
            },
          )
        } finally {
          cache.close()
        }
      }
    },
    {
      auth: '/src/services/gmailAuthorization.ts',
      bridge: '/src/repositories/gmailCacheBridge.ts',
      store: '/src/repositories/mailCache/repository.ts',
    },
  )
}
async function intercept(page: Page) {
  const state = {
    email: 'identity-canary@example.invalid',
    seen: [] as string[],
    missing: 0,
    delay: '',
    started: false,
    release: () => {},
    rate: false,
  }
  await page.route('https://gmail.googleapis.com/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    expect(req.method()).toBe('GET')
    const name = url.pathname.split('/').at(-1)!
    state.seen.push(name)
    const emailAddress = state.email
    if (state.delay === name) {
      state.delay = ''
      await new Promise<void>((resolve) => {
        state.release = resolve
        state.started = true
      })
    }
    if (name === 'profile') {
      expect(url.pathname + url.search).toBe(
        '/gmail/v1/users/me/profile?fields=emailAddress',
      )
      if (state.rate)
        return route.fulfill({ status: 429, headers: { 'Retry-After': '60' } })
      return route.fulfill({ json: { emailAddress } })
    }
    expect(url.pathname + url.search).toBe(
      '/gmail/v1/users/me/messages/' +
        name +
        '?format=METADATA&fields=id,internalDate',
    )
    if (state.missing-- > 0) return route.fulfill({ status: 404 })
    return route.fulfill({ json: { id: name, internalDate: '123' } })
  })
  return state
}
test('explicit enrollment, empty access, ordered challenge and private storage', async ({
  page,
}) => {
  const logs: string[] = []
  page.on('console', (msg) => logs.push(msg.text()))
  await boot(page)
  const state = await intercept(page)
  expect(
    await page.evaluate(async () => (await indexedDB.databases()).length),
  ).toBe(0)
  expect(await page.evaluate(() => window.identityAction('restore'))).toBe(
    'locked',
  )
  expect(await page.evaluate(() => window.identityAction('enable'))).toBe('ok')
  expect(await page.evaluate(() => window.identityAction('restore'))).toBe('ok')
  expect(state.seen).toEqual(['profile', 'profile', 'profile'])
  await page.evaluate(() => window.sample('fill'))
  expect(
    await page.evaluate(() =>
      window.view.read().then(
        () => false,
        () => true,
      ),
    ),
  ).toBe(true)
  state.missing = 2
  expect(await page.evaluate(() => window.identityAction('restore'))).toBe('ok')
  expect(state.seen.slice(-4)).toEqual(['profile', 'a', 'b', 'c'])
  expect(
    await page.evaluate(async () => (await window.view.summary()).indexed),
  ).toBe(4)
  const clean = await page.evaluate(async () => {
    const r = indexedDB.open('inbox-intelligence-mail')
    const db = await new Promise<IDBDatabase>(
      (resolve) => (r.onsuccess = () => resolve(r.result)),
    )
    const rows = await Promise.all(
      ['entries', 'control'].map(
        (name) =>
          new Promise((resolve) => {
            const get = db.transaction(name).objectStore(name).getAll()
            get.onsuccess = () => resolve(get.result)
          }),
      ),
    )
    db.close()
    return !/browser-test-token|identity-canary|emailAddress|snippet|internalDate|body/i.test(
      JSON.stringify([rows, localStorage, sessionStorage]),
    )
  })
  expect(clean).toBe(true)
  expect(logs.some((l) => /browser-test-token|identity-canary/.test(l))).toBe(
    false,
  )
  state.missing = 4
  expect(await page.evaluate(() => window.identityAction('restore'))).toBe(
    'missing',
  )
  expect(state.seen.slice(-4)).toEqual(['profile', 'a', 'b', 'c'])
  expect(
    await page.evaluate(() =>
      window.view.summary().then(
        () => false,
        () => true,
      ),
    ),
  ).toBe(true)
  expect(await page.evaluate(() => window.identityAction('replace'))).toBe('ok')
})
for (const operation of ['delete', 'replace', 'clear'] as const) {
  test(
    'cross-tab ' + operation + ' while verifying rejects obsolete admission',
    async ({ page, context }) => {
      await boot(page)
      const state = await intercept(page)
      expect(await page.evaluate(() => window.identityAction('enable'))).toBe(
        'ok',
      )
      await page.evaluate(() => window.sample('fill'))
      const other = await context.newPage()
      await boot(other)
      state.delay = operation === 'clear' ? 'profile' : 'a'
      const result = page.evaluate(() => window.identityAction('restore'))
      await expect.poll(() => state.started).toBe(true)
      await other.evaluate((op) => window.sample(op), operation)
      state.release()
      expect(await result).toBe('stale')
    },
  )
}
test('account switch, concurrent resolution, caller cancellation and rate delay', async ({
  page,
}) => {
  await boot(page)
  const state = await intercept(page)
  expect(await page.evaluate(() => window.identityAction('enable'))).toBe('ok')
  state.delay = 'profile'
  const a = page.evaluate(() => window.identityAction('restore'))
  await expect.poll(() => state.started).toBe(true)
  await page.evaluate(async () => {
    await window.grant.disconnect()
    await window.authorize()
  })
  state.email = 'second@example.invalid'
  expect(await page.evaluate(() => window.identityAction('restore'))).toBe(
    'locked',
  )
  state.release()
  expect(await a).toBe('cancelled')
  state.email = 'identity-canary@example.invalid'
  state.started = false
  state.delay = 'profile'
  const overlapping = page.evaluate(() => window.identityAction('restore'))
  await expect.poll(() => state.started).toBe(true)
  expect(await page.evaluate(() => window.identityAction('restore'))).toBe('ok')
  state.release()
  expect(await overlapping).toBe('cancelled')
  await page.evaluate(() => window.control.abort())
  expect(
    await page.evaluate(() =>
      window.view.read().then(
        () => false,
        () => true,
      ),
    ),
  ).toBe(true)
  await page.evaluate(() => {
    window.control = new AbortController()
  })
  state.rate = true
  const n = state.seen.length
  for (let i = 0; i < 2; i++)
    expect(await page.evaluate(() => window.identityAction('restore'))).toBe(
      'rate_limited',
    )
  expect(state.seen.length).toBe(n + 1)
})
test('retention expires during challenge and provider authorization remains valid', async ({
  page,
}) => {
  // The hosting page also purges expired data at startup. Under load that purge
  // can win and report stale, so keep it out of this bridge-only check.
  await page.addInitScript(() => {
    indexedDB.databases = async () => []
  })
  await boot(page)
  const state = await intercept(page)
  expect(await page.evaluate(() => window.identityAction('enable'))).toBe('ok')
  await page.evaluate(() => window.sample('fill'))
  state.delay = 'a'
  const result = page.evaluate(() => window.identityAction('restore'))
  await expect.poll(() => state.started).toBe(true)
  await page.evaluate(async () => {
    // Move only the synthetic enrollment clock back, leaving the OAuth clock intact.
    const open = indexedDB.open('inbox-intelligence-mail')
    const db = await new Promise<IDBDatabase>(
      (resolve) => (open.onsuccess = () => resolve(open.result)),
    )
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('control', 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject()
      const r = tx.objectStore('control').openCursor()
      r.onsuccess = () => {
        const row = r.result
        if (!row) return
        if (row.key !== 'root') {
          const v = row.value
          v.expiresAt = Date.now() - 1
          v.consentAt = v.enabledAt = v.expiresAt - 30 * 86400000
          v.job.updatedAt = v.enabledAt
          row.update(v)
        }
        row.continue()
      }
    })
    db.close()
  })
  state.release()
  expect(await result).toBe('locked')
  expect(await page.evaluate(() => window.grant.getSnapshot().status)).toBe(
    'connected',
  )
})

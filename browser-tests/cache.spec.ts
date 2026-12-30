import { expect, test, type Page } from '@playwright/test'
import { mockGoogle } from './fixtures/google'
import { source } from './fixtures/workspaceControls'

const click = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).click()
async function connect(page: Page) {
  await source(page)
  await click(page, 'Connect Gmail')
  await click(page, 'Authorize Gmail')
  await expect(page.locator('.app-shell')).toHaveAttribute(
    'data-retained-live-message-count',
    '2',
  )
  await page.keyboard.press('Escape')
}
async function setup(page: Page) {
  const google = await mockGoogle(page)
  const state = { emailAddress: 'account-a@example.invalid', calls: 0 }
  await page.route('**/users/me/profile**', (route) => {
    state.calls++
    return route.fulfill({ json: { emailAddress: state.emailAddress } })
  })
  await page.goto('/app/settings')
  await connect(page)
  return { google, state }
}
async function enroll(page: Page) {
  await click(page, 'Review local storage')
  await click(page, 'Allow local storage')
  await expect(page.getByText(/Cache unlocked until/)).toBeVisible()
}
async function records(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('inbox-intelligence-mail')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject()
    })
    const tx = db.transaction(['entries', 'control'])
    const rows = await Promise.all(
      ['entries', 'control'].map(
        (name) =>
          new Promise<unknown[]>((resolve, reject) => {
            const req = tx.objectStore(name).getAll()
            req.onsuccess = () => resolve(req.result)
            req.onerror = () => reject()
          }),
      ),
    )
    db.close()
    return {
      entries: rows[0].length,
      accounts: rows[1].length - 1,
      clean:
        !/browser-test-token|snippet|payload|attachment|headers|example.invalid|Synthetic full-message/i.test(
          JSON.stringify(rows),
        ),
    }
  })
}
async function confirm(page: Page, button: string) {
  page.once('dialog', (dialog) => dialog.accept())
  await click(page, button)
}
test('mobile consent, cancellation, input validation, renewal and current deletion', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 })
  const { google, state } = await setup(page)
  await click(page, 'Review local storage')
  await expect(page.getByRole('spinbutton')).toHaveValue('100')
  await page.keyboard.press('Escape')
  await expect(
    page.getByRole('button', { name: 'Review local storage' }),
  ).toBeFocused()
  await click(page, 'Review local storage')
  await click(page, 'Stay session only')
  expect(await page.evaluate(() => indexedDB.databases())).toEqual([])
  await click(page, 'Review local storage')
  for (const n of ['0', '1.5', '5001']) {
    await page.getByRole('spinbutton').fill(n)
    await click(page, 'Allow local storage')
    await expect(page.getByRole('dialog')).toBeVisible()
  }
  expect(state.calls).toBe(0)
  await page.getByRole('spinbutton').fill('5000')
  await click(page, 'Allow local storage')
  await expect(page.getByText(/Import limit: 5000/)).toBeVisible()
  expect(await records(page)).toEqual({ entries: 0, accounts: 1, clean: true })
  expect(google.requests).toHaveLength(5)
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true)
  await click(page, 'Renew for 30 days')
  await expect(page.getByText(/Retention renewed/)).toBeVisible()
  await confirm(page, 'Clear current cache')
  await expect(page.getByText('Current mailbox cache cleared.')).toBeVisible()
  expect((await records(page)).accounts).toBe(0)
  await expect(page.locator('.app-shell')).toHaveAttribute(
    'data-retained-live-message-count',
    '0',
  )
})
test('disconnect retains consent, B cannot open A, reconnect, duplicate enrollment and delete', async ({
  page,
}) => {
  const { state } = await setup(page)
  await enroll(page)
  await click(page, 'Disconnect only')
  expect((await records(page)).accounts).toBe(1)
  state.emailAddress = 'b@example.invalid'
  await connect(page)
  await click(page, 'Unlock existing cache')
  await expect(page.getByText(/No enrollment found/)).toBeVisible()
  await click(page, 'Disconnect only')
  state.emailAddress = 'account-a@example.invalid'
  await connect(page)
  await click(page, 'Review local storage')
  await click(page, 'Allow local storage')
  await expect(page.getByText(/Already enrolled/)).toBeVisible()
  await click(page, 'Unlock existing cache')
  await expect(page.getByText(/Cache unlocked until/)).toBeVisible()
  await confirm(page, 'Disconnect and delete')
  await expect(page.getByText('Current mailbox cache cleared.')).toBeVisible()
  expect((await records(page)).accounts).toBe(0)
})
test('disconnected second tab clears all and invalidates the visible workspace', async ({
  page,
  context,
}) => {
  await setup(page)
  await enroll(page)
  const other = await context.newPage()
  await mockGoogle(other)
  await other.goto('/app/settings')
  await confirm(other, 'Clear all mailbox data')
  await expect(
    other.getByText('All local mailbox caches cleared.'),
  ).toBeVisible()
  await expect(page.locator('.app-shell')).toHaveAttribute(
    'data-retained-live-message-count',
    '0',
  )
  await expect(page.getByText(/Cache changed/)).toBeVisible()
})
test('storage failure and provider revocation failure are independent', async ({
  page,
}) => {
  await setup(page)
  await enroll(page)
  await page.evaluate(() => {
    IDBObjectStore.prototype.delete = function () {
      throw new DOMException('', 'QuotaExceededError')
    }
    const oauth = window.google?.accounts?.oauth2
    if (!oauth) throw new Error('Missing synthetic provider')
    Object.assign(oauth, {
      revoke: (_: string, done: (s: object) => void) =>
        done({ successful: false }),
    })
  })
  await confirm(page, 'Clear current cache')
  await expect(page.getByText(/Local deletion failed/)).toBeVisible()
  await click(page, 'Revoke Google access')
  await expect(page.locator('.cache-settings')).toContainText(
    'revocation could not be confirmed',
  )
  expect((await records(page)).accounts).toBe(1)
})

test('missed broadcast is caught on pageshow and closes an active reader', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    BroadcastChannel.prototype.postMessage = () => {}
  })
  await setup(page)
  await enroll(page)
  await page
    .getByRole('button', { name: 'Inbox explorer', exact: true })
    .click()
  await page.locator('.mail-row').first().click()
  await expect(page.getByText(/Synthetic full-message body/)).toBeVisible()
  const other = await context.newPage()
  await other.addInitScript(() => {
    BroadcastChannel.prototype.postMessage = () => {}
  })
  await mockGoogle(other)
  await other.goto('/app/settings')
  await confirm(other, 'Clear all mailbox data')
  await expect(
    other.getByText('All local mailbox caches cleared.'),
  ).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')))
  await expect(page.locator('.app-shell')).toHaveAttribute(
    'data-retained-live-message-count',
    '0',
  )
  await expect(page.getByText(/Synthetic full-message body/)).toHaveCount(0)
})
test('retention expiry on resume blocks access and purges expired consent', async ({
  page,
}) => {
  await setup(page)
  await enroll(page)
  // Expire the consent only after the first read of the new cache settles.
  await expect(page.getByRole('group', { name: 'Gmail import' })).toBeVisible()
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const req = indexedDB.open('inbox-intelligence-mail')
      req.onsuccess = () => resolve(req.result)
    })
    const tx = db.transaction('control', 'readwrite')
    const store = tx.objectStore('control')
    const r = store.getAll()
    r.onsuccess = () => {
      const a = r.result.find((x) => x.key !== 'root')
      a.enabledAt = a.consentAt = Date.now() - 30 * 86400000 - 1
      a.expiresAt = a.consentAt + 30 * 86400000
      a.job.updatedAt = a.consentAt
      store.put(a)
    }
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve()
    })
    db.close()
    window.dispatchEvent(new Event('pageshow'))
  })
  await expect(page.getByText(/Cache changed|Consent expired/)).toBeVisible()
  await click(page, 'Unlock existing cache')
  await expect(page.getByText(/Consent expired/)).toBeVisible()
  expect((await records(page)).accounts).toBe(0)
})
test('disconnect during profile request prevents late enrollment after rotation', async ({
  page,
}) => {
  await setup(page)
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/users/me/profile**', async (route) => {
    await gate
    await route.fulfill({ json: { emailAddress: 'late@example.invalid' } })
  })
  const started = page.waitForRequest('**/users/me/profile**')
  await click(page, 'Review local storage')
  await click(page, 'Allow local storage')
  await started
  await click(page, 'Disconnect only')
  await connect(page)
  release()
  await expect(page.locator('.cache-settings')).toContainText('Session only')
  expect((await records(page)).accounts).toBe(0)
})
test('cross-tab clear during enrollment fences the delayed profile response', async ({
  page,
  context,
}) => {
  await setup(page)
  const other = await context.newPage()
  await mockGoogle(other)
  await other.goto('/app/settings')
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/users/me/profile**', async (route) => {
    await gate
    await route.fulfill({ json: { emailAddress: 'late@example.invalid' } })
  })
  const started = page.waitForRequest('**/users/me/profile**')
  await click(page, 'Review local storage')
  await click(page, 'Allow local storage')
  await started
  await confirm(other, 'Clear all mailbox data')
  await expect(
    other.getByText('All local mailbox caches cleared.'),
  ).toBeVisible()
  release()
  await expect(
    page.getByText(/Cache changed|Cache access denied/),
  ).toBeVisible()
  expect((await records(page)).accounts).toBe(0)
})
test('unavailable storage preserves the session-only sample', async ({
  page,
}) => {
  await setup(page)
  await page.evaluate(() => {
    indexedDB.open = () => {
      throw new DOMException('', 'SecurityError')
    }
  })
  await click(page, 'Unlock existing cache')
  await expect(page.getByText(/Browser storage unavailable/)).toBeVisible()
  await expect(page.locator('.app-shell')).toHaveAttribute(
    'data-retained-live-message-count',
    '2',
  )
})

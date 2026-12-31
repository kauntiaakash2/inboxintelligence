import { expect, test, type Page } from '@playwright/test'
import { mockGoogle } from './fixtures/google'
import { filters, source } from './fixtures/workspaceControls'

const newest = Date.UTC(2026, 10, 1)
const internalMs = (n: number) => newest - n * 3600000
const click = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).click()

async function connect(page: Page) {
  await source(page)
  await click(page, 'Connect Gmail')
  await click(page, 'Authorize Gmail')
  await page.keyboard.press('Escape')
}
async function setup(page: Page) {
  const google = await mockGoogle(page)
  const state = { emailAddress: 'account-a@example.invalid' }
  await page.route('**/users/me/profile**', (route) =>
    route.fulfill({ json: { emailAddress: state.emailAddress } }),
  )
  await page.route('**/messages/m*fields=id,internalDate', (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-1)!
    return route.fulfill({
      json: { id, internalDate: String(internalMs(Number(id.slice(1)))) },
    })
  })
  await page.goto('/app/settings')
  await connect(page)
  return { google, state }
}
async function enroll(page: Page) {
  await click(page, 'Review local storage')
  await page.getByRole('spinbutton').fill('5000')
  await click(page, 'Allow local storage')
  await expect(page.getByText(/Cache unlocked until/)).toBeVisible()
}
/** Seeds many synthetic rows directly. import.spec.ts covers real imports. */
async function seed(page: Page, total: number, damaged = -1) {
  await page.evaluate(
    async ({ total, newest, damaged }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open('inbox-intelligence-mail')
        open.onsuccess = () => resolve(open.result)
        open.onerror = () => reject(open.error)
      })
      const tx = db.transaction(['entries', 'control'], 'readwrite')
      const control = tx.objectStore('control')
      const all = control.getAll()
      all.onsuccess = () => {
        const account = all.result.find((row) => row.key !== 'root')
        Object.assign(account.job, {
          state: 'completed',
          stop: 'exhausted',
          selectedCount: total,
          reservations: total,
        })
        control.put(account)
        for (let n = 0; n < total; n++)
          tx.objectStore('entries').put({
            partition: account.key,
            id: 'm' + String(n).padStart(4, '0'),
            state: 'indexed',
            senderName: 'Saved Sender ' + (n % 3),
            senderAddress: `saved${n % 3}@example.test`,
            subject: n === damaged ? '' : 'Saved message ' + n,
            internalMs: newest - n * 3600000,
            labels: n % 2 ? ['INBOX'] : ['INBOX', 'UNREAD'],
            fetchedAt: account.enabledAt,
          })
      }
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
      db.close()
    },
    { total, newest, damaged },
  )
}
async function reopen(page: Page) {
  await page.reload()
  await expect(page.locator('.app-shell')).toBeVisible()
  await connect(page)
}
const inbox = (page: Page) =>
  page.getByRole('button', { name: 'Inbox explorer', exact: true }).click()
const coverage = (page: Page) => page.locator('.coverage-note')

test('reload, reconnect and unlock restores saved mail without reading bodies', async ({
  page,
}) => {
  const { google } = await setup(page)
  await enroll(page)
  await seed(page, 250)
  await reopen(page)
  await inbox(page)
  await expect(page.getByText('Saved message 0', { exact: true })).toHaveCount(
    0,
  )
  await page.goBack()
  const before = google.requests.length
  await click(page, 'Unlock existing cache')
  await expect(coverage(page)).toContainText(
    '250 of 250 saved messages loaded; 0 failed, 0 pending.',
  )
  await expect(coverage(page)).toContainText('may be out of date')
  expect(
    google.requests
      .slice(before)
      .every((url) => url.searchParams.get('format') !== 'full'),
  ).toBe(true)
  await inbox(page)
  await expect(page.locator('.results-heading strong')).toHaveText(
    '252 messages',
  )
  // Search covers every loaded message, including rows below the fold.
  await page
    .getByRole('textbox', { name: 'Search messages' })
    .fill('message 249')
  await expect(page.locator('.mail-row')).toHaveCount(1)
  await filters(page)
  await click(page, 'Reset filters')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Insights', exact: true }).click()
  await expect(page.locator('.insights-summary')).toContainText('252 received')
})
test('another account cannot unlock or see saved mail', async ({ page }) => {
  const { state } = await setup(page)
  await enroll(page)
  await seed(page, 3)
  state.emailAddress = 'b@example.invalid'
  await reopen(page)
  await click(page, 'Unlock existing cache')
  await expect(page.getByText(/No enrollment found/)).toBeVisible()
  await inbox(page)
  await expect(page.getByText(/Saved message/)).toHaveCount(0)
})
test('damaged saved data stays locked and leaves the live sample usable', async ({
  page,
}) => {
  await setup(page)
  await enroll(page)
  await seed(page, 150, 149)
  await reopen(page)
  await click(page, 'Unlock existing cache')
  await expect(page.getByText(/failed validation/)).toBeVisible()
  await inbox(page)
  await expect(page.locator('.mail-row')).toHaveCount(2)
  await expect(page.getByText(/Saved message/)).toHaveCount(0)
})
test('saved mail stays usable when the live sample fails, then locks away', async ({
  page,
}) => {
  await setup(page)
  await enroll(page)
  await seed(page, 3)
  await page.route('**/users/me/messages?**', (route) =>
    route.fulfill({ status: 403, json: {} }),
  )
  await reopen(page)
  await click(page, 'Unlock existing cache')
  await expect(coverage(page)).toContainText('3 of 3 saved messages loaded')
  await expect(coverage(page)).toContainText('Live sample unavailable')
  await inbox(page)
  await expect(page.locator('.mail-row')).toHaveCount(3)
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await click(page, 'Lock cache')
  await inbox(page)
  await expect(page.locator('.mail-row')).toHaveCount(0)
})
test('opening a saved message reads only that message and survives restoration', async ({
  page,
}) => {
  const { google } = await setup(page)
  await enroll(page)
  await seed(page, 3)
  await reopen(page)
  await click(page, 'Unlock existing cache')
  await expect(coverage(page)).toContainText('3 of 3 saved messages loaded')
  await inbox(page)
  await page.getByText('Saved message 1', { exact: true }).click()
  await expect(page.getByText(/Synthetic full-message body/)).toBeVisible()
  expect(
    google.requests.filter((url) => url.searchParams.get('format') === 'full'),
  ).toHaveLength(1)
})
for (const width of [320, 1440])
  test(`5,000 saved messages stay responsive at ${width}px`, async ({
    page,
  }) => {
    test.setTimeout(90000)
    await page.setViewportSize({ width, height: 800 })
    await setup(page)
    await enroll(page)
    await seed(page, 5000)
    await reopen(page)
    await click(page, 'Unlock existing cache')
    await expect(coverage(page)).toContainText('5000 of 5000', {
      timeout: 30000,
    })
    const timing = await page.locator('.restore-timing').innerText()
    console.log(width, timing)
    if (width < 700) await click(page, 'Open navigation')
    await inbox(page)
    await expect(page.locator('.results-heading strong')).toHaveText(
      '5002 messages',
    )
    await expect(page.locator('.mail-row')).toHaveCount(200)
    await click(page, 'Show 200 more')
    await expect(page.locator('.mail-row')).toHaveCount(400)
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true)
  })

import { expect, test, type Page } from '@playwright/test'
import { mockGoogle } from './fixtures/google'
import { source } from './fixtures/workspaceControls'

const newest = Date.UTC(2026, 10, 1)
const click = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).click()
const panel = (page: Page) => page.getByRole('group', { name: 'Gmail import' })
const saved = (page: Page) => panel(page).locator('dd').first()
const coverage = (page: Page) => page.locator('.coverage-note')

type Reply = {
  status?: number
  json?: unknown
  headers?: Record<string, string>
}
/** Synthetic mailbox. Only the documented read-only routes are served. */
async function gmail(page: Page, total: number) {
  await mockGoogle(page)
  const state = {
    total,
    unexpected: [] as string[],
    imported: [] as string[],
    /** Applies to import and sample requests alike, after `armed` is set. */
    armed: false,
    override: undefined as
      ((id: string) => Promise<Reply | undefined> | undefined) | undefined,
  }
  await page.route('https://gmail.googleapis.com/**', async (route) => {
    const url = new URL(route.request().url())
    const id = url.pathname.split('/').at(-1)!
    const query = url.searchParams
    if (id === 'profile')
      return route.fulfill({
        json: { emailAddress: 'account-a@example.invalid' },
      })
    const internalDate = String(newest - Number(id.slice(1)) * 3600000)
    if (query.get('fields') === 'id,internalDate')
      return route.fulfill({ json: { id, internalDate } })
    if (
      route.request().method() !== 'GET' ||
      (id !== 'messages' && query.get('format') !== 'METADATA')
    ) {
      state.unexpected.push(url.pathname)
      return route.abort()
    }
    const reply = state.armed ? await state.override?.(id) : undefined
    if (reply) return route.fulfill(reply)
    if (id === 'messages') {
      const offset = Number(query.get('pageToken') ?? 0)
      const end = Math.min(
        state.total,
        offset + Number(query.get('maxResults')),
      )
      return route.fulfill({
        json: {
          messages: Array.from({ length: end - offset }, (_, i) => ({
            id: 'm' + (offset + i),
          })),
          nextPageToken: end < state.total ? String(end) : undefined,
        },
      })
    }
    if (state.armed) state.imported.push(id)
    return route.fulfill({
      json: {
        id,
        internalDate,
        labelIds: ['INBOX'],
        payload: {
          headers: [
            { name: 'From', value: 'Import Sender <import@example.test>' },
            { name: 'Subject', value: 'Imported message ' + id },
          ],
        },
      },
    })
  })
  return state
}
/** Lets a set number of messages through, then holds until released. */
function hold(state: Awaited<ReturnType<typeof gmail>>, after: number) {
  let release = () => {}
  const gate = new Promise<void>((resolve) => (release = resolve))
  const start = state.imported.length
  state.override = async () => {
    if (state.imported.length - start >= after) await gate
    return undefined
  }
  return () => {
    state.override = undefined
    release()
  }
}
async function connect(page: Page) {
  await source(page)
  await click(page, 'Connect Gmail')
  await click(page, 'Authorize Gmail')
  await page.keyboard.press('Escape')
  await expect(coverage(page)).toContainText('selected messages loaded')
}
async function ready(page: Page, total: number, limit = 5000) {
  const state = await gmail(page, total)
  await page.goto('/app/settings')
  await connect(page)
  await click(page, 'Review local storage')
  await page.getByRole('spinbutton').fill(String(limit))
  await click(page, 'Allow local storage')
  await expect(panel(page)).toContainText('Nothing imported yet')
  state.armed = true
  return state
}
async function reopen(
  page: Page,
  state: Awaited<ReturnType<typeof gmail>> | null,
) {
  if (state) state.armed = false
  await page.reload()
  await connect(page)
  await click(page, 'Unlock existing cache')
  await expect(panel(page)).toBeVisible()
  if (state) state.armed = true
}

for (const [total, limit, text] of [
  [0, 5000, 'reached the end of the listing'],
  [100, 5000, 'reached the end of the listing'],
  [101, 100, 'finished at your limit of 100'],
  [1000, 5000, 'reached the end of the listing'],
] as const)
  test(`imports ${total} messages with a limit of ${limit}`, async ({
    page,
  }) => {
    test.setTimeout(90000)
    const state = await ready(page, total, limit)
    expect(state.imported).toEqual([])
    await click(page, 'Start import')
    await expect(panel(page)).toContainText(text, { timeout: 80000 })
    const expected = Math.min(total, limit)
    await expect(saved(page)).toHaveText(String(expected))
    // Every message was requested once. Live copies are not counted twice.
    expect(state.imported.length).toBe(expected)
    expect(new Set(state.imported).size).toBe(expected)
    expect(state.unexpected).toEqual([])
    await click(page, 'Inbox explorer')
    if (expected)
      await expect(
        page.getByText(`${expected} messages`, { exact: true }),
      ).toBeVisible()
  })

test('pauses, resumes after a reload and keeps earlier messages', async ({
  page,
}) => {
  const state = await ready(page, 300)
  state.override = async () => {
    await new Promise((resolve) => setTimeout(resolve, 30))
    return undefined
  }
  await click(page, 'Start import')
  await expect(saved(page)).not.toHaveText('0')
  await click(page, 'Pause import')
  await expect(panel(page)).toContainText('Import paused')
  const count = Number(await saved(page).textContent())
  expect(count).toBeGreaterThan(0)
  expect(count).toBeLessThan(300)
  const before = new Set(state.imported)
  await reopen(page, state)
  await expect(saved(page)).toHaveText(String(count))
  state.imported.length = 0
  state.override = undefined
  await click(page, 'Resume import')
  await expect(panel(page)).toContainText('Import finished')
  await expect(saved(page)).toHaveText('300')
  // Only requests in flight at the pause may be repeated.
  expect(state.imported.filter((id) => before.has(id)).length).toBeLessThan(5)
})

test('continues after repeated unannounced reloads', async ({ page }) => {
  const state = await ready(page, 60)
  let shown = 0
  for (let n = 0; n < 2; n++) {
    const release = hold(state, 20)
    await click(page, n ? 'Resume import' : 'Start import')
    await expect
      .poll(async () => Number(await saved(page).textContent()))
      .toBeGreaterThan(shown)
    shown = Number(await saved(page).textContent())
    await reopen(page, state)
    release()
    expect(Number(await saved(page).textContent())).toBeGreaterThanOrEqual(
      shown,
    )
  }
  await click(page, 'Resume import')
  await expect(panel(page)).toContainText('Import finished')
  await expect(saved(page)).toHaveText('60')
})

test('cancelling keeps saved messages and leaves the cache unlocked', async ({
  page,
}) => {
  const state = await ready(page, 300)
  state.override = async () => {
    await new Promise((resolve) => setTimeout(resolve, 30))
    return undefined
  }
  await click(page, 'Start import')
  await expect(saved(page)).not.toHaveText('0')
  page.once('dialog', (dialog) => dialog.accept())
  await click(page, 'Cancel import')
  await expect(panel(page)).toContainText('Import cancelled')
  const count = await saved(page).textContent()
  expect(Number(count)).toBeGreaterThan(0)
  await expect(page.getByText(/Cache unlocked until/)).toBeVisible()
  await expect(coverage(page)).toContainText(`${count} of ${count} saved`)
  await expect(panel(page).getByRole('button', { name: /import/ })).toHaveCount(
    0,
  )
})

test('retries only failures that can succeed', async ({ page }) => {
  test.setTimeout(60000)
  const state = await ready(page, 12)
  state.override = async (id) =>
    id === 'm1'
      ? { status: 503, json: {} }
      : id === 'm2'
        ? { status: 404, json: {} }
        : undefined
  await click(page, 'Start import')
  await expect(panel(page)).toContainText('1 of 2 can be retried', {
    timeout: 30000,
  })
  await expect(saved(page)).toHaveText('10')
  state.override = undefined
  state.imported.length = 0
  await click(page, 'Retry failed messages')
  await expect(saved(page)).toHaveText('11')
  await expect(panel(page)).toContainText('cannot be retried')
  expect(state.imported).toEqual(['m1'])
})

test('a long rate limit is shown and cannot be skipped', async ({ page }) => {
  const state = await ready(page, 20)
  let requests = 0
  state.override = async () => {
    requests++
    return {
      status: 429,
      json: {},
      headers: {
        'Retry-After': '3600',
        'Access-Control-Expose-Headers': 'Retry-After',
      },
    }
  }
  await click(page, 'Start import')
  await expect(panel(page)).toContainText('Gmail asked the app to wait until')
  const count = requests
  await click(page, 'Resume import')
  await expect(
    page.getByRole('button', { name: 'Resume import' }),
  ).toBeEnabled()
  expect(requests).toBe(count)
})

test('refused permission can be resumed later', async ({ page }) => {
  const state = await ready(page, 20)
  state.override = async () => ({ status: 403, json: {} })
  await click(page, 'Start import')
  await expect(panel(page)).toContainText('Gmail refused access')
  state.override = undefined
  await click(page, 'Resume import')
  await expect(saved(page)).toHaveText('20')
})

test('expired access hides saved mail and the import resumes after unlocking', async ({
  page,
}) => {
  const state = await ready(page, 40)
  state.override = async () =>
    state.imported.length >= 12 ? { status: 401, json: {} } : undefined
  await click(page, 'Start import')
  await expect(panel(page)).toHaveCount(0)
  await expect(page.getByText(/^Imported message/)).toHaveCount(0)
  state.override = undefined
  await reopen(page, state)
  await click(page, 'Resume import')
  await expect(saved(page)).toHaveText('40')
})

test('going offline pauses without failing messages', async ({
  page,
  context,
}) => {
  const state = await ready(page, 200)
  state.override = async () => {
    await new Promise((resolve) => setTimeout(resolve, 30))
    return undefined
  }
  await click(page, 'Start import')
  await expect(saved(page)).not.toHaveText('0')
  await context.setOffline(true)
  await expect(page.getByText('You are offline. Import paused.')).toBeVisible()
  await expect(panel(page)).toContainText('Import paused')
  await expect(panel(page).locator('dd').nth(2)).toHaveText('0')
  await context.setOffline(false)
  state.override = undefined
  await click(page, 'Resume import')
  await expect(saved(page)).toHaveText('200')
})

test('a second tab cannot import at the same time, then catches up', async ({
  page,
  context,
}) => {
  const state = await ready(page, 200)
  const release = hold(state, 20)
  await click(page, 'Start import')
  await expect(saved(page)).not.toHaveText('0')
  const other = await context.newPage()
  await gmail(other, 200)
  await other.goto('/app/settings')
  await connect(other)
  await click(other, 'Unlock existing cache')
  await click(other, 'Resume import')
  await expect(other.getByText(/another tab is importing/)).toBeVisible()
  await expect(other.getByText(/Cache unlocked until/)).toBeVisible()
  release()
  await expect(panel(page)).toContainText('Import finished', { timeout: 20000 })
  await click(other, 'Resume import')
  await expect(saved(other)).toHaveText('200')
  await expect(coverage(other)).toContainText('200 of 200 saved')
})

test('renewing does not change the last import activity', async ({ page }) => {
  await ready(page, 3)
  await click(page, 'Start import')
  await expect(panel(page)).toContainText('Import finished')
  const time = await panel(page).locator('time').getAttribute('datetime')
  await page.waitForTimeout(50)
  await click(page, 'Renew for 30 days')
  await expect(page.getByText(/Retention renewed/)).toBeVisible()
  await reopen(page, null)
  await expect(panel(page).locator('time')).toHaveAttribute('datetime', time!)
})

test('search covers imported messages while the import runs', async ({
  page,
}) => {
  const state = await ready(page, 300, 300)
  state.override = async () => {
    await new Promise((resolve) => setTimeout(resolve, 10))
    return undefined
  }
  await click(page, 'Start import')
  await click(page, 'Inbox explorer')
  await page
    .getByRole('textbox', { name: 'Search messages' })
    .fill('message m250')
  await expect(page.getByText('Imported message m250')).toBeVisible({
    timeout: 20000,
  })
})

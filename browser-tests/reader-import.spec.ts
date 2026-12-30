import { expect, test, type Page } from '@playwright/test'
import { mockGoogle } from './fixtures/google'
import {
  click,
  connect,
  coverage,
  hold,
  panel,
  ready,
  saved,
} from './fixtures/importMailbox'
import { source } from './fixtures/workspaceControls'

const pane = (page: Page) =>
  page.getByRole('region', { name: 'Message reading pane' })
const frame = (page: Page) => page.locator('iframe.reader-formatted')
const inbox = (page: Page) => click(page, 'Inbox explorer')
const row = (page: Page, id: string) =>
  page.locator('.mail-row', {
    has: page.getByText(`Imported message ${id}`, { exact: true }),
  })

async function split(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(() =>
    localStorage.setItem(
      'inbox-intelligence.workspace',
      JSON.stringify({
        schemaVersion: 2,
        sidebarState: 'expanded',
        density: 'comfortable',
        readingLayout: 'split',
        defaultView: 'Inbox explorer',
      }),
    ),
  )
  await page.route('https://images.example.test/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg"/>',
    }),
  )
}
/** Imports a mailbox larger than the live sample, so m150 is saved only. */
async function imported(page: Page) {
  await split(page)
  const state = await ready(page, 180)
  await click(page, 'Start import')
  await expect(panel(page)).toContainText('Import finished')
  return state
}
async function openSaved(page: Page) {
  await inbox(page)
  await row(page, 'm150').click()
}

test('an open message is not refetched or rebuilt while an import runs', async ({
  page,
}) => {
  await split(page)
  const state = await ready(page, 180)
  const release = hold(state, 20)
  await click(page, 'Start import')
  await expect(saved(page)).not.toHaveText('0')
  await inbox(page)
  await row(page, 'm3').click()
  await click(page, 'Load remote images')
  await expect(page.getByText('Images enabled for this message.')).toBeVisible()
  await frame(page).evaluate((node) => node.setAttribute('data-kept', ''))
  release()
  await expect(coverage(page)).toContainText('180 of 180 saved')
  await expect(frame(page)).toHaveAttribute('data-kept', '')
  await expect(page.getByText('Images enabled for this message.')).toBeVisible()
  await expect(pane(page)).toContainText('Imported message m3')
  await expect(row(page, 'm3')).toHaveAttribute('aria-current', 'true')
  expect(state.full).toEqual(['m3'])
})

test('image permission does not carry to another message or a reopened one', async ({
  page,
}) => {
  const state = await imported(page)
  await openSaved(page)
  await click(page, 'Load remote images')
  await expect(page.getByText('Images enabled for this message.')).toBeVisible()
  const allow = page.getByRole('button', { name: 'Load remote images' })
  for (const id of ['m151', 'm150']) {
    await row(page, id).click()
    await expect(pane(page)).toContainText(`Imported message ${id}`)
    await expect(allow).toBeVisible()
  }
  expect(state.full).toEqual(['m150', 'm151', 'm150'])
})

test('leaving the inbox closes the message until it is chosen again', async ({
  page,
}) => {
  const state = await imported(page)
  await openSaved(page)
  await expect(frame(page)).toBeVisible()
  await click(page, 'Settings')
  await inbox(page)
  await expect(row(page, 'm150')).toBeVisible()
  await expect(pane(page)).toHaveCount(0)
  expect(state.full).toEqual(['m150'])
})

test('unlocking again does not reopen or request a message', async ({
  page,
}) => {
  const state = await imported(page)
  await openSaved(page)
  await expect(frame(page)).toBeVisible()
  await click(page, 'Settings')
  await click(page, 'Lock cache')
  await inbox(page)
  await expect(row(page, 'm150')).toHaveCount(0)
  await expect(pane(page)).toHaveCount(0)
  await click(page, 'Settings')
  await click(page, 'Unlock existing cache')
  await inbox(page)
  await expect(row(page, 'm150')).toBeVisible()
  await expect(pane(page)).toHaveCount(0)
  expect(state.full).toEqual(['m150'])
})

for (const reason of ['disconnect', 'delete', 'missed broadcast'] as const)
  test(`a slow message reply after ${reason} is never shown`, async ({
    page,
    context,
  }) => {
    if (reason === 'missed broadcast')
      await context.addInitScript(() => {
        BroadcastChannel.prototype.postMessage = () => {}
      })
    const state = await imported(page)
    let release = () => {}
    state.fullGate = new Promise<void>((resolve) => (release = resolve))
    await openSaved(page)
    await expect(page.getByText(/Loading message content/)).toBeVisible()
    if (reason === 'disconnect')
      await (
        await source(page)
      )
        .getByRole('button', { name: 'Disconnect Gmail / use mock' })
        .click()
    else if (reason === 'delete') {
      await click(page, 'Settings')
      page.once('dialog', (dialog) => dialog.accept())
      await click(page, 'Clear current cache')
      await expect(
        page.getByText('Current mailbox cache cleared.'),
      ).toBeVisible()
      await inbox(page)
    } else {
      const other = await context.newPage()
      await mockGoogle(other)
      await other.goto('/app/settings')
      other.once('dialog', (dialog) => dialog.accept())
      await click(other, 'Clear all mailbox data')
      await expect(
        other.getByText('All local mailbox caches cleared.'),
      ).toBeVisible()
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    }
    await expect(pane(page)).toHaveCount(0)
    release()
    await page.waitForTimeout(300)
    await expect(page.getByText('Body of m150')).toHaveCount(0)
    await expect(frame(page)).toHaveCount(0)
    await expect(row(page, 'm150')).toHaveCount(0)
    expect(state.full).toEqual(['m150'])
  })

test('switching accounts leaves nothing from the first account', async ({
  page,
}) => {
  const state = await imported(page)
  await openSaved(page)
  await expect(frame(page)).toBeVisible()
  await page.getByRole('textbox', { name: 'Search messages' }).fill('m150')
  await (
    await source(page)
  )
    .getByRole('button', { name: 'Disconnect Gmail / use mock' })
    .click()
  await expect(
    page.getByRole('textbox', { name: 'Search messages' }),
  ).toHaveValue('')
  state.email = 'account-b@example.invalid'
  state.total = 5
  state.armed = false
  await connect(page)
  await click(page, 'Settings')
  await click(page, 'Unlock existing cache')
  await expect(page.getByText(/No enrollment found/)).toBeVisible()
  await inbox(page)
  await expect(page.locator('.mail-row')).toHaveCount(5)
  await expect(pane(page)).toHaveCount(0)
  expect(state.full).toEqual(['m150'])
})

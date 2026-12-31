import { expect, test, type Page } from '@playwright/test'
import { click, connect, gmail, ready, reopen } from './fixtures/importMailbox'

const open = async (page: Page, view: string) =>
  page.getByRole('button', { name: view, exact: true }).first().click()
const row = (page: Page, id: string) =>
  page.locator('.mail-row', { hasText: 'Imported message ' + id })
const form = (page: Page) =>
  page.getByRole('form', { name: 'Change category or priority' })
async function choose(page: Page, category: string, button: string) {
  await form(page).getByLabel('Category').selectOption(category)
  await form(page).getByLabel('Priority').selectOption('High')
  await form(page).getByRole('button', { name: button, exact: true }).click()
}

test('a choice survives a reload, stays with its account and never reaches Gmail', async ({
  page,
}) => {
  const state = await ready(page, 3)
  await click(page, 'Start import')
  await open(page, 'Inbox explorer')
  await row(page, 'm1').click()
  await choose(page, 'Finance', 'Change this message')
  await expect(form(page)).toContainText('Changed for this message')
  await expect(form(page)).toContainText('saved in this browser')
  await click(page, 'Close message')
  await expect(row(page, 'm1')).toContainText('Finance')
  await expect(row(page, 'm2')).toContainText('Uncategorized')

  await open(page, 'Settings')
  await reopen(page, state)
  await expect(page.getByText('1 saved for messages and senders')).toBeVisible()
  await open(page, 'Inbox explorer')
  await expect(row(page, 'm1')).toContainText('Finance')

  // The same message IDs under another account show the rule result.
  state.email = 'account-b@example.invalid'
  await page.goto('/app/settings')
  await connect(page)
  await click(page, 'Review local storage')
  await click(page, 'Allow local storage')
  await expect(page.getByText('0 saved for messages and senders')).toBeVisible()
  await open(page, 'Inbox explorer')
  await expect(row(page, 'm1')).toContainText('Uncategorized')
  expect(state.unexpected).toEqual([])
})

test('a sender choice covers all its mail and undo restores the rule', async ({
  page,
}) => {
  await ready(page, 3)
  await open(page, 'Inbox explorer')
  await row(page, 'm0').click()
  await choose(page, 'Orders', 'Change all from this sender')
  await click(page, 'Close message')
  for (const id of ['m0', 'm1', 'm2'])
    await expect(row(page, id)).toContainText('Orders')
  await row(page, 'm2').click()
  await choose(page, 'Personal', 'Change this message')
  await form(page).getByRole('button', { name: 'Undo', exact: true }).click()
  // The sender choice applies again once the message choice is gone.
  await expect(form(page).getByLabel('Category')).toHaveValue('Orders')
  await form(page).getByRole('button', { name: 'Undo for this sender' }).click()
  await expect(form(page).getByLabel('Category')).toHaveValue('Uncategorized')
})

test('changing an open message does not request it again', async ({ page }) => {
  const state = await ready(page, 2)
  await open(page, 'Inbox explorer')
  await row(page, 'm0').click()
  await expect.poll(() => state.full).toEqual(['m0'])
  await choose(page, 'Finance', 'Change this message')
  await expect(form(page)).toContainText('Changed for this message')
  await page.waitForTimeout(300)
  expect(state.full).toEqual(['m0'])
})

test('demo choices reach Insights and end with the visit', async ({ page }) => {
  await page.goto('/app')
  await page.locator('.mail-row').first().click()
  await choose(page, 'Finance', 'Change this message')
  await expect(form(page)).toContainText('last until you reload')
  await click(page, 'Close message')
  await open(page, 'Insights')
  await expect(
    page.locator('.metric-row', { hasText: 'Changed by you' }),
  ).toContainText('1 · 1%')
  await page.getByLabel('Period').selectOption('7')
  await expect(page.locator('.insights-summary')).toContainText('28 received')
  await open(page, 'Settings')
  page.on('dialog', (dialog) => dialog.accept())
  await click(page, 'Reset all changes')
  await expect(page.getByText('0 saved for messages and senders')).toBeVisible()
  await page.reload()
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    'Finance',
  )
})

test('Insights and the change form fit a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  const spill = (within: string) =>
    page.evaluate((selector) => {
      const wide = [...document.querySelectorAll(selector + ' *')].filter(
        (item) => {
          const box = item.getBoundingClientRect()
          return box.width > 1 && (box.right > innerWidth + 1 || box.left < -1)
        },
      )
      return wide.map((item) => item.className || item.tagName)
    }, within)
  await page.goto('/app/analytics')
  await expect(page.getByRole('heading', { name: 'Top senders' })).toBeVisible()
  expect(await spill('main')).toEqual([])
  await page.goto('/app')
  await page.locator('.mail-row').first().click()
  await form(page).scrollIntoViewIfNeeded()
  expect(await spill('dialog[open]')).toEqual([])
})

test('a malformed sender address cannot lock the mailbox cache', async ({
  page,
}) => {
  const state = await gmail(page, 2)
  state.armed = true
  state.override = (id) =>
    id === 'm0'
      ? Promise.resolve({
          json: {
            id,
            internalDate: String(Date.UTC(2026, 10, 1)),
            labelIds: ['INBOX'],
            payload: {
              headers: [
                { name: 'From', value: 'Odd <bad\u0001name@example.test>' },
                { name: 'Subject', value: 'Imported message m0' },
              ],
            },
          },
        })
      : undefined
  await page.goto('/app/settings')
  await connect(page)
  await click(page, 'Review local storage')
  await click(page, 'Allow local storage')
  await expect(page.getByText('0 saved for messages and senders')).toBeVisible()
  await open(page, 'Inbox explorer')
  await row(page, 'm0').click()
  const everyone = form(page).getByRole('button', {
    name: 'Change all from this sender',
  })
  if (await everyone.count()) await everyone.click()
  await choose(page, 'Finance', 'Change this message')
  await expect(form(page)).toContainText('saved in this browser')
  await click(page, 'Close message')
  await expect(row(page, 'm0')).toContainText('Finance')
})

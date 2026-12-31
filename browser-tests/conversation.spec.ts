import { expect, test, type Page } from '@playwright/test'
import { click, ready } from './fixtures/importMailbox'

const panel = (page: Page) => page.getByRole('region', { name: 'Conversation' })
async function open(page: Page, id: string) {
  await page
    .getByRole('button', { name: 'Inbox explorer', exact: true })
    .first()
    .click()
  await page.locator('.mail-row', { hasText: 'Imported message ' + id }).click()
}

test('a conversation loads only on request and opens unloaded messages on click', async ({
  page,
}) => {
  const state = await ready(page, 3)
  await open(page, 'm1')
  await expect.poll(() => state.full).toEqual(['m1'])
  expect(state.threads).toBe(0)
  await click(page, 'Show conversation')
  await expect(panel(page).getByRole('listitem')).toHaveCount(2)
  await expect(panel(page)).toContainText('1 message in Spam or Trash')
  // Listing the thread requests no bodies.
  expect(state.full).toEqual(['m1'])
  await panel(page)
    .getByRole('button', { name: /Thread m90/ })
    .click()
  await expect.poll(() => state.full).toEqual(['m1', 'm90'])
  await expect(
    page.getByRole('heading', { name: 'Imported message m90' }),
  ).toBeVisible()
  await expect(panel(page).getByRole('listitem')).toHaveCount(2)
  expect(state.threads).toBe(1)
  // Closing forgets the thread, so nothing loads again by itself.
  await click(page, 'Close message')
  await expect(page.getByText('Imported message m90')).toHaveCount(0)
  await open(page, 'm1')
  await expect(
    page.getByRole('button', { name: 'Show conversation' }),
  ).toBeVisible()
  expect(state.unexpected).toEqual([])
})

test('a slow conversation never appears under another message or after disconnect', async ({
  page,
}) => {
  const state = await ready(page, 3)
  let release = () => {}
  state.threadGate = new Promise<void>((resolve) => (release = resolve))
  await open(page, 'm1')
  await click(page, 'Show conversation')
  await expect.poll(() => state.threads).toBe(1)
  await click(page, 'Close message')
  await open(page, 'm2')
  release()
  await page.waitForTimeout(300)
  await expect(panel(page).getByRole('listitem')).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Show conversation' }),
  ).toBeVisible()
})

import { expect, test, type Page } from '@playwright/test'
import { click, connect, gmail } from './fixtures/importMailbox'

const dialog = (page: Page) => page.locator('dialog.compose')
async function write(page: Page, to = 'friend@example.test') {
  await click(page, 'Compose')
  await dialog(page).getByLabel('To', { exact: true }).fill(to)
  await dialog(page).getByLabel('Subject').fill('नमस्ते <b>hi</b>')
  await dialog(page)
    .getByLabel('Message')
    .fill('Body <img src=x onerror=alert(1)>')
}

test('review shows exactly what would go out and makes no request', async ({
  page,
}) => {
  const requests: string[] = []
  await page.goto('/app')
  await expect(page.locator('.mail-row').first()).toBeVisible()
  page.on('request', (request) => requests.push(request.url()))
  await write(page, 'nope')
  await click(page, 'Review')
  await expect(dialog(page).getByRole('alert')).toContainText('"nope" in To')
  await dialog(page)
    .getByLabel('To', { exact: true })
    .fill('friend@example.test')
  await dialog(page)
    .getByLabel('Bcc', { exact: true })
    .fill('hidden@example.test')
  await click(page, 'Review')
  await expect(dialog(page)).toContainText('नमस्ते <b>hi</b>')
  await expect(dialog(page)).toContainText('Bcc, hidden from others')
  await expect(dialog(page).locator('img')).toHaveCount(0)
  await dialog(page)
    .getByRole('button', { name: 'Simulate sending' })
    .dblclick()
  await expect(dialog(page)).toContainText('accepted. Nothing was sent')
  await click(page, 'Close draft')
  await expect(dialog(page)).toHaveCount(0)
  expect(requests).toEqual([])
  expect(
    await page.evaluate(() => JSON.stringify([localStorage, sessionStorage])),
  ).not.toContain('friend@example.test')
})

test('a lost answer needs confirmation and an edit needs a new review', async ({
  page,
}) => {
  await page.goto('/app')
  await write(page)
  await click(page, 'Review')
  await dialog(page).getByLabel('Simulated result').selectOption('unknown')
  await click(page, 'Simulate sending')
  await expect(dialog(page)).toContainText('may have gone out')
  await expect(
    dialog(page).getByRole('button', { name: 'Simulate sending' }),
  ).toHaveCount(0)
  await click(page, 'Edit draft')
  await dialog(page).getByLabel('Subject').fill('Changed')
  await click(page, 'Review')
  await expect(dialog(page)).toContainText('Changed')
})

test('closing an edited draft asks first, by button or Escape', async ({
  page,
}) => {
  await page.goto('/app')
  await write(page)
  let answer = false
  const asked: string[] = []
  page.on('dialog', (prompt) => {
    asked.push(prompt.message())
    return answer ? prompt.accept() : prompt.dismiss()
  })
  await page.keyboard.press('Escape')
  await expect.poll(() => asked.length).toBe(1)
  await expect(dialog(page)).toBeVisible()
  answer = true
  await click(page, 'Close draft')
  await expect(dialog(page)).toHaveCount(0)
})

test('reply quotes the message, and Gmail mode offers no compose at all', async ({
  page,
}) => {
  await gmail(page, 2)
  await page.goto('/app')
  await page.locator('.mail-row').first().click()
  await click(page, 'Reply')
  await expect(dialog(page).getByLabel('Subject')).toHaveValue(/^Re: /)
  await expect(dialog(page).getByLabel('Message')).toHaveValue(
    /^\s*On .*wrote:\n>/,
  )
  await click(page, 'Close draft')
  await click(page, 'Close message')
  await connect(page)
  await expect(page.getByRole('button', { name: 'Compose' })).toHaveCount(0)
  await page.locator('.mail-row').first().click()
  await expect(page.getByRole('button', { name: 'Reply' })).toHaveCount(0)
})

test('repeated Escape cannot lose a draft or leave Compose stuck', async ({
  page,
}) => {
  await page.goto('/app')
  await write(page)
  let answer = false
  page.on('dialog', (prompt) => (answer ? prompt.accept() : prompt.dismiss()))
  for (let n = 0; n < 4; n++) await page.keyboard.press('Escape')
  await expect(dialog(page)).toBeVisible()
  await expect(dialog(page).getByLabel('To', { exact: true })).toHaveValue(
    'friend@example.test',
  )
  answer = true
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
  await click(page, 'Compose')
  await expect(dialog(page)).toBeVisible()
})

test('reply all adds the other recipients, never you', async ({ page }) => {
  await page.goto('/app')
  await page
    .locator('.mail-row', { hasText: 'Dinner this weekend?' })
    .first()
    .click()
  await click(page, 'Reply all')
  await expect(dialog(page).getByLabel('To', { exact: true })).toHaveValue(
    'Maya Chen <maya@friends.example>',
  )
  await expect(dialog(page).getByLabel('Cc', { exact: true })).toHaveValue(
    'Sam Rivera <sam@friends.example>, lee@friends.example',
  )
  await expect(dialog(page).getByLabel('Bcc', { exact: true })).toHaveValue('')
  await click(page, 'Close draft')
  await click(page, 'Close message')
  // Nobody else received this one, so there is nothing to add.
  await page.locator('.mail-row', { hasText: 'Your interview' }).first().click()
  await expect(
    page.getByRole('button', { name: 'Reply', exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Reply all' })).toHaveCount(0)
})

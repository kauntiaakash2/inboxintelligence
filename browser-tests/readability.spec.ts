import { expect, test, type Locator, type Page } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { mockGoogle } from './fixtures/google'
import { source } from './fixtures/workspaceControls'
import {
  marketingMime,
  marketingPlain,
  marketingUrl,
} from '../src/tests/marketingFixture'
const technical =
  'CSS tutorial\n\n.card { color: red; font-size: 14px; }\n.button { display: block; padding: 1px; }\nRead https://docs.example.test/reference\nमी\u200cروم 👩\u200d💻 ₹999'
// A click dispatched in the same frame as its scroll can hit the sandboxed email
// frame's previous position. Scroll first and let it paint before clicking.
async function afterScroll(target: Locator) {
  await target.scrollIntoViewIfNeeded()
  await target.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  )
}
async function fixture(page: Page) {
  const google = await mockGoogle(page)
  let fullRequests = 0
  await page.route(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/*?*',
    async (route) => {
      const url = new URL(route.request().url())
      if (url.searchParams.get('format') !== 'full') return route.fallback()
      expect(route.request().method()).toBe('GET')
      fullRequests++
      const id = url.pathname.split('/').at(-1)
      await route.fulfill({
        json: {
          id,
          payload:
            id === 'recent'
              ? marketingMime()
              : {
                  mimeType: 'multipart/alternative',
                  parts: [
                    {
                      mimeType: 'text/plain',
                      body: {
                        data: Buffer.from(technical).toString('base64url'),
                      },
                    },
                    {
                      mimeType: 'text/html',
                      body: {
                        data: Buffer.from(
                          '<p>Different technical alternative</p>',
                        ).toString('base64url'),
                      },
                    },
                  ],
                },
        },
      })
    },
  )
  await page.goto('/app')
  await (
    await source(page)
  )
    .getByRole('button', { name: 'Connect Gmail' })
    .click()
  await page.getByRole('button', { name: 'Authorize Gmail' }).click()
  await expect(page.getByText(/2 of 3 selected messages loaded/)).toBeVisible()
  await page.keyboard.press('Escape')
  return { ...google, count: () => fullRequests }
}
for (const width of [1440, 390])
  test(`marketing MIME selection, original text and inert inspection at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const external: string[] = []
    const logs: string[] = []
    page.on('request', (request) => {
      if (
        /(?:click|preferences|pixel)\.example\.test/.test(
          new URL(request.url()).hostname,
        )
      )
        external.push('unexpected resource')
    })
    page.on('console', (message) => logs.push(message.text()))
    const google = await fixture(page)
    expect(google.count()).toBe(0)
    await page.locator('.mail-row').first().click()
    const view = page.getByRole('combobox', { name: 'Message text view' })
    await expect(view).toHaveValue('formatted')
    await view.selectOption('readable')
    const body = page.locator('.reader-text')
    await expect(body).toContainText('Build your next skill')
    await expect(body).toContainText('₹1,499')
    await expect(body).toContainText('30 November')
    await expect(body).toContainText('Plan | Price')
    await expect(body).toContainText(
      'Terms apply. Prices include applicable taxes.',
    )
    await expect(body).toContainText('Unsubscribe')
    expect(await body.textContent()).not.toMatch(
      /\.offer|email-table|token=|Hidden|(?:\u200b|\u034f)/,
    )
    expect((await body.textContent())?.match(/Explore courses/g)).toHaveLength(
      1,
    )
    await expect(view).toHaveValue('readable')
    await mkdir('output/playwright', { recursive: true })
    await writeFile(
      `output/playwright/readability-after-${width}.txt`,
      (await body.textContent()) ?? '',
    )
    await page.screenshot({
      path: `output/playwright/readability-${width}.png`,
    })
    await view.selectOption('original')
    expect(await body.textContent()).toBe(marketingPlain)
    await view.selectOption('readable')
    const inspect = page.getByText('Inspect link destinations (3)', {
      exact: true,
    })
    await inspect.focus()
    await page.keyboard.press('Enter')
    const destination = page
      .locator('details[aria-label="Link destinations"] summary')
      .filter({ hasText: /^Explore courses$/ })
    await destination.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByText(marketingUrl, { exact: true })).toBeVisible()
    await expect(
      page.locator(
        '.detail-body a,.detail-body img,.detail-body script,.detail-body iframe',
      ),
    ).toHaveCount(0)
    expect(
      await page.evaluate(() => Reflect.get(globalThis, 'marketingAttack')),
    ).toBeUndefined()
    expect(google.count()).toBe(1)
    expect(external).toEqual([])
    expect(
      await page.evaluate(() =>
        JSON.stringify({
          local: { ...localStorage },
          session: { ...sessionStorage },
          history: history.state,
          url: location.href,
        }),
      ),
    ).not.toMatch(/click\.example|Build your next skill|token=/)
    expect(logs.join('\n')).not.toMatch(
      /click\.example|Build your next skill|token=/,
    )
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true)
    await view.selectOption('original')
    await page.keyboard.press('Escape')
    await expect(body).toHaveCount(0)
    await page.locator('.mail-row').nth(1).click()
    await view.selectOption('readable')
    await expect(body).toHaveText(technical)
    await expect(
      page.getByText(/This plain-text view has no inspected link destinations/),
    ).toBeVisible()
    await expect(
      page.getByRole('combobox', { name: 'Message text view' }),
    ).toHaveValue('readable')
    expect(google.count()).toBe(2)
    expect(google.writes).toEqual([])
  })
for (const width of [320, 390, 768, 1024, 1440])
  test(`reader diagnostics work inside the active dialog at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    const google = await fixture(page)
    if (new URL(page.url()).port === '4102')
      await page.evaluate(() =>
        navigator.clipboard.writeText('synthetic-sentinel'),
      )
    await page.locator('.mail-row').first().click()
    await page
      .getByRole('combobox', { name: 'Message text view' })
      .selectOption('readable')
    await expect(page.locator('.reader-text')).toContainText(
      'Build your next skill',
    )
    const diagnostic = page
      .locator('.detail-body')
      .getByText('Reader structure (development only)')
      .locator('..')
    if (new URL(page.url()).port === '4102') {
      await expect(diagnostic).toHaveCount(0)
      await expect(
        page.getByRole('button', { name: 'Copy structural fields' }),
      ).toHaveCount(0)
      await expect(
        page.getByRole('textbox', {
          name: 'Approved structural JSON for manual copy',
        }),
      ).toHaveCount(0)
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        'synthetic-sentinel',
      )
      expect(google.count()).toBe(1)
      return
    }
    await expect(diagnostic).toHaveCount(1)
    await diagnostic.locator('summary').first().click()
    await expect(
      diagnostic.getByText('Reader implementation: phase3b-diagnostic-v2'),
    ).toBeVisible()
    const toggle = diagnostic.getByRole('checkbox', {
      name: /Enable structural diagnostics/,
    })
    await expect(toggle).not.toBeChecked()
    await afterScroll(toggle)
    await toggle.check()
    await expect(
      diagnostic.getByText('contaminated_plain', { exact: true }),
    ).toBeVisible()
    const copy = diagnostic.getByRole('button', {
      name: 'Copy structural fields',
    })
    await afterScroll(copy)
    await copy.click()
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    expect(JSON.parse(copied)).toMatchObject({
      outcome: 'parsed',
      plainCandidates: 1,
      htmlCandidates: 1,
      selected: 'html',
    })
    expect(copied).not.toMatch(
      /Build your next skill|click\.example\.test|token=|recent|browser-test-token/,
    )
    await page
      .getByRole('combobox', { name: 'Message text view' })
      .selectOption('original')
    await expect(page.locator('.reader-text')).toHaveText(marketingPlain)
    await page.getByRole('button', { name: 'Close message' }).click()
    await expect(diagnostic).toHaveCount(0)
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      copied,
    )
    await (
      await source(page)
    )
      .getByRole('button', { name: 'Disconnect Gmail / use mock' })
      .click()
    expect(google.writes).toEqual([])
  })
test('manual structural JSON remains available when clipboard copying is blocked', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: () => Promise.reject(new Error('synthetic clipboard block')),
      },
    })
  })
  await fixture(page)
  await page.locator('.mail-row').first().click()
  const diagnostic = page
    .locator('.detail-body')
    .getByText('Reader structure (development only)')
    .locator('..')
  if (new URL(page.url()).port === '4102') {
    await expect(diagnostic).toHaveCount(0)
    return
  }
  await diagnostic.locator('summary').first().click()
  const toggle = diagnostic.getByRole('checkbox', {
    name: /Enable structural diagnostics/,
  })
  await afterScroll(toggle)
  await toggle.check()
  const manual = diagnostic.getByRole('textbox', {
    name: 'Approved structural JSON for manual copy',
  })
  await expect(manual).toBeVisible()
  const payload = await manual.inputValue()
  expect(JSON.parse(payload)).toMatchObject({
    outcome: 'parsed',
    plainCandidates: 1,
    htmlCandidates: 1,
  })
  expect(payload).not.toMatch(
    /Build your next skill|click\.example\.test|token=/,
  )
  const copy = diagnostic.getByRole('button', {
    name: 'Copy structural fields',
  })
  await afterScroll(copy)
  await copy.click()
  await expect(diagnostic.getByText(/Clipboard blocked/)).toBeVisible()
  await manual.focus()
  const selection = await manual.evaluate((element) => {
    const field = element as HTMLTextAreaElement
    return [field.selectionStart, field.selectionEnd, field.value.length]
  })
  expect(selection).toEqual([0, payload.length, payload.length])
})
test('split pane exposes the same opt-in structural diagnostic', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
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
  const google = await fixture(page)
  await page.locator('.mail-row').first().click()
  await page
    .getByRole('combobox', { name: 'Message text view' })
    .selectOption('readable')
  await expect(page.locator('.reader-text')).toContainText(
    'Build your next skill',
  )
  const diagnostic = page
    .locator('.detail-body')
    .getByText('Reader structure (development only)')
    .locator('..')
  if (new URL(page.url()).port === '4102') {
    await expect(diagnostic).toHaveCount(0)
    expect(google.count()).toBe(1)
    return
  }
  await expect(diagnostic).toHaveCount(1)
  await diagnostic.locator('summary').first().click()
  const toggle = diagnostic.getByRole('checkbox', {
    name: /Enable structural diagnostics/,
  })
  await afterScroll(toggle)
  await toggle.check()
  await expect(
    diagnostic.getByText('contaminated_plain', { exact: true }),
  ).toBeVisible()
  const copy = diagnostic.getByRole('button', {
    name: 'Copy structural fields',
  })
  await afterScroll(copy)
  await copy.click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).not.toMatch(
    /Build your next skill|click\.example\.test|token=/,
  )
  expect(google.count()).toBe(2)
  await page.getByRole('button', { name: 'Close message' }).click()
  await expect(diagnostic).toHaveCount(0)
})
test('pane selection clears original-view and destination state', async ({
  page,
}) => {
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
  const google = await fixture(page)
  await page.locator('.mail-row').first().click()
  await page
    .getByRole('combobox', { name: 'Message text view' })
    .selectOption('original')
  expect(await page.locator('.reader-text').textContent()).toBe(marketingPlain)
  await page.locator('.mail-row').nth(1).click()
  await page
    .getByRole('combobox', { name: 'Message text view' })
    .selectOption('readable')
  await expect(page.locator('.reader-text')).toHaveText(technical)
  await expect(
    page.getByRole('combobox', { name: 'Message text view' }),
  ).toHaveValue('readable')
  await expect(
    page.locator('details[aria-label="Link destinations"]'),
  ).toHaveCount(0)
  await (
    await source(page)
  )
    .getByRole('button', { name: 'Disconnect Gmail / use mock' })
    .click()
  await expect(page.locator('.reader-text')).toHaveCount(0)
  expect(google.count()).toBe(2)
})

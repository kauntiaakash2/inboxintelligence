import { expect, test } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { mockGoogle } from './fixtures/google'
import { source } from './fixtures/workspaceControls'
const secret = 'SYNTHETIC-READER-SENTINEL'
const text = `${secret}\nनमस्ते ✉ café\n\n<script>globalThis.readerAttack=true</script>\n<img src="https://tracker.invalid/pixel" onerror="alert(1)">\njavascript:alert(1)`
const full = (id: string, body = text) => ({
  id,
  payload: {
    mimeType: 'multipart/mixed',
    headers: [
      { name: 'To', value: 'Synthetic Recipient <recipient@example.test>' },
    ],
    parts: [
      {
        mimeType: 'multipart/alternative',
        parts: [
          {
            mimeType: 'text/html',
            body: {
              data: Buffer.from(
                '<img src=https://tracker.invalid/pixel>',
              ).toString('base64url'),
            },
          },
          {
            mimeType: 'text/plain',
            headers: [
              { name: 'Content-Type', value: 'text/plain; charset=utf-8' },
            ],
            body: { data: Buffer.from(body).toString('base64url') },
          },
        ],
      },
      {
        mimeType: 'application/pdf',
        filename: 'synthetic-agenda.pdf',
        body: { attachmentId: 'not-downloaded', size: 123 },
      },
    ],
  },
})
async function connect(page: import('@playwright/test').Page) {
  await page.goto('/app')
  await (
    await source(page)
  )
    .getByRole('button', { name: 'Connect Gmail' })
    .click()
  await page.getByRole('button', { name: 'Authorize Gmail' }).click()
  await expect(
    page.getByText(/2 of 3 selected messages loaded; 1 failed/),
  ).toBeVisible()
  await page.keyboard.press('Escape')
}
for (const width of [1440, 390])
  test(`on-demand inert text, retention and measured reader aggregates at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    const { writes } = await mockGoogle(page)
    let count = 0
    const consoleMessages: string[] = []
    const external: string[] = []
    page.on('console', (message) => consoleMessages.push(message.text()))
    page.on('request', (request) => {
      if (new URL(request.url()).hostname === 'tracker.invalid')
        external.push('tracker')
    })
    await page.route(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/*?*',
      async (route) => {
        const url = new URL(route.request().url())
        if (url.searchParams.get('format') !== 'full') {
          await route.fallback()
          return
        }
        expect(route.request().method()).toBe('GET')
        count++
        await new Promise((resolve) => setTimeout(resolve, 40))
        await route.fulfill({
          json: full(url.pathname.split('/').at(-1) ?? ''),
        })
      },
    )
    await connect(page)
    expect(count).toBe(0)
    await page.locator('.mail-row').first().click()
    await expect(page.locator('.reader-text')).toContainText(secret)
    expect(count).toBe(1)
    await expect(
      page.getByRole('region', { name: 'Attachments' }),
    ).toContainText('synthetic-agenda.pdf')
    expect(
      await page
        .locator('.detail-body img,.detail-body script,.detail-body a')
        .count(),
    ).toBe(0)
    expect(
      await page.evaluate(() => Reflect.get(globalThis, 'readerAttack')),
    ).toBeUndefined()
    expect(external).toEqual([])
    await mkdir('output/playwright', { recursive: true })
    await page.screenshot({ path: `output/playwright/reader-${width}.png` })
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true)
    if (width === 1440)
      await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
    else await page.keyboard.press('Escape')
    await expect(page.locator('.reader-text')).toHaveCount(0)
    await page.locator('.mail-row').first().click()
    await expect(page.locator('.reader-text')).toContainText(secret)
    expect(count).toBe(2)
    await page.keyboard.press('Escape')
    await source(page)
    await page.getByText('Message-reader diagnostics', { exact: true }).click()
    const diagnostics = page.locator('.reader-diagnostics')
    await expect(diagnostics).toContainText('requestAttempts2')
    await expect(diagnostics).toContainText('successes2')
    await expect(diagnostics).toContainText('retries0')
    const measured = await diagnostics
      .locator('dl > div')
      .evaluateAll((nodes) =>
        Object.fromEntries(
          nodes.map((node) => [
            node.querySelector('dt')?.textContent,
            node.querySelector('dd')?.textContent,
          ]),
        ),
      )
    await writeFile(
      `output/playwright/reader-measurements-${width}.json`,
      JSON.stringify(
        { source: 'intercepted synthetic Gmail responses', ...measured },
        null,
        2,
      ),
    )
    expect(JSON.stringify(measured)).not.toMatch(
      /SYNTHETIC|recipient|agenda|recent|older/,
    )
    expect(
      await page.evaluate(() =>
        JSON.stringify({
          local: { ...localStorage },
          session: { ...sessionStorage },
          url: location.href,
          history: history.state,
        }),
      ),
    ).not.toMatch(
      /SYNTHETIC-READER|recipient@example|agenda.pdf|browser-test-token/,
    )
    expect(consoleMessages.join('\n')).not.toMatch(
      /SYNTHETIC-READER|recipient@example|browser-test-token/,
    )
    await page
      .getByRole('button', { name: 'Disconnect Gmail / use mock' })
      .click()
    await expect(page.locator('.reader-diagnostics')).toHaveCount(0)
    expect(writes).toEqual([])
  })
test('active pane deduplication, late responses, close and disconnect races', async ({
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
  await mockGoogle(page)
  let release: () => void = () => {}
  let count = 0
  const wait = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/*?*',
    async (route) => {
      const url = new URL(route.request().url())
      if (url.searchParams.get('format') !== 'full') {
        await route.fallback()
        return
      }
      count++
      const id = url.pathname.split('/').at(-1) ?? ''
      if (id === 'recent') await wait
      await route
        .fulfill({
          json: full(
            id,
            id === 'recent' ? 'Stale first body' : 'Current second body',
          ),
        })
        .catch(() => {})
    },
  )
  await connect(page)
  await page.locator('.mail-row').first().click()
  await expect(page.getByText(/Loading message content/)).toBeVisible()
  await page.locator('.mail-row').first().click()
  expect(count).toBe(1)
  await page.locator('.mail-row').nth(1).click()
  await expect(page.locator('.reader-text')).toHaveText('Current second body')
  release()
  await expect(page.locator('.reader-text')).not.toContainText(
    'Stale first body',
  )
  expect(count).toBe(2)
  await page.setViewportSize({ width: 390, height: 900 })
  await expect(page.getByRole('dialog')).toContainText('Current second body')
  expect(count).toBe(2)
  await page.keyboard.press('Escape')
  await expect(page.locator('.reader-text')).toHaveCount(0)
  await page.locator('.mail-row').first().click()
  await expect(page.locator('.reader-text')).toContainText('Stale first body')
  await page.keyboard.press('Escape')
  await (
    await source(page)
  )
    .getByRole('button', { name: 'Disconnect Gmail / use mock' })
    .click()
  await expect(page.locator('.reader-text')).toHaveCount(0)
})
for (const status of [401, 403])
  test(`FULL ${status} has safe recovery and no writes`, async ({ page }) => {
    await mockGoogle(page)
    let fail = true
    await page.route(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/*?*',
      async (route) => {
        const url = new URL(route.request().url())
        if (url.searchParams.get('format') !== 'full') {
          await route.fallback()
          return
        }
        await route.fulfill(
          fail
            ? { status, json: { error: 'SYNTHETIC PRIVATE PROVIDER ERROR' } }
            : {
                json: full(
                  url.pathname.split('/').at(-1) ?? '',
                  'Recovered readable text',
                ),
              },
        )
      },
    )
    await connect(page)
    await page.locator('.mail-row').first().click()
    await expect(page.getByRole('alert')).toBeVisible()
    await expect(page.getByRole('alert')).not.toContainText('SYNTHETIC PRIVATE')
    if (status === 401) {
      await expect(page.locator('.reader-text')).toHaveCount(0)
      await expect(page.getByText('96 messages', { exact: true })).toBeVisible()
    } else {
      fail = false
      await page.getByRole('button', { name: 'Retry message' }).click()
      await expect(page.locator('.reader-text')).toHaveText(
        'Recovered readable text',
      )
    }
  })

for (const width of [1440, 390])
  test(`HTML-only Coursera-style message is readable and inert at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    const { requests, writes } = await mockGoogle(page)
    const external: string[] = []
    page.on('request', (request) => {
      if (request.url().includes('tracker.invalid'))
        external.push(request.url())
    })
    const html = `<style>.offer{color:red}.tracking{display:none}</style>
      <h1>Explore new courses</h1><p>नमस्ते, café! Learn at your pace.</p>
      <ul><li>Choose a topic</li><li>Start learning</li></ul>
      <a href="https://tracker.invalid/click?token=${'x'.repeat(300)}">Explore courses</a>
      <p><a href="https://tracker.invalid/click">https://tracker.invalid/${'y'.repeat(300)}</a></p>
      <img src="https://tracker.invalid/open"><iframe src="https://tracker.invalid/frame"></iframe>
      <script>globalThis.readerAttack=true</script><form action="https://tracker.invalid/send"><input value="secret"></form>`
    await page.route(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/*?*',
      async (route) => {
        const url = new URL(route.request().url())
        if (url.searchParams.get('format') !== 'full') return route.fallback()
        await route.fulfill({
          json: {
            id: url.pathname.split('/').at(-1),
            payload: {
              mimeType: 'text/html',
              headers: [
                { name: 'Content-Type', value: 'text/html; charset=UTF-8' },
              ],
              body: { data: Buffer.from(html).toString('base64url') },
            },
          },
        })
      },
    )
    await connect(page)
    await page.locator('.mail-row').first().click()
    await expect(page.getByTitle('Formatted email content')).toBeVisible()
    await page
      .getByRole('combobox', { name: 'Message text view' })
      .selectOption('readable')
    const reader = page.locator('.reader-text')
    await expect(reader).toContainText('Explore new courses')
    await expect(reader).toContainText('नमस्ते, café! Learn at your pace.')
    await expect(reader).toContainText('• Choose a topic')
    await expect(reader).toContainText('Link to tracker.invalid')
    await expect(reader).not.toContainText('.offer')
    await expect(reader).not.toContainText('token=')
    expect(
      await page
        .locator(
          '.detail-body img,.detail-body iframe,.detail-body script,.detail-body form,.detail-body a',
        )
        .count(),
    ).toBe(0)
    expect(
      await page.evaluate(() => Reflect.get(globalThis, 'readerAttack')),
    ).toBeUndefined()
    expect(external).toEqual([])
    expect(requests.some((url) => url.pathname.includes('/attachments'))).toBe(
      false,
    )
    expect(writes).toEqual([])
    await mkdir('output/playwright', { recursive: true })
    await page.screenshot({
      path: `output/playwright/reader-html-${width}.png`,
    })
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true)
  })

test('out-of-line body is disclosed without an attachment request', async ({
  page,
}) => {
  const { requests, writes } = await mockGoogle(page)
  await page.route(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/*?*',
    async (route) => {
      const url = new URL(route.request().url())
      if (url.searchParams.get('format') !== 'full') return route.fallback()
      await route.fulfill({
        json: {
          id: url.pathname.split('/').at(-1),
          payload: {
            mimeType: 'text/plain',
            body: { attachmentId: 'not-downloaded', size: 128 },
          },
        },
      })
    },
  )
  await connect(page)
  await page.locator('.mail-row').first().click()
  await expect(page.getByText(/separate attachment body/)).toBeVisible()
  expect(requests.some((url) => url.pathname.includes('/attachments'))).toBe(
    false,
  )
  expect(writes).toEqual([])
})
test('disconnect during a delayed FULL request cannot restore content', async ({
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
  await mockGoogle(page)
  let release: () => void = () => {}
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/*?*',
    async (route) => {
      const url = new URL(route.request().url())
      if (url.searchParams.get('format') !== 'full') {
        await route.fallback()
        return
      }
      await pending
      await route
        .fulfill({
          json: full(
            url.pathname.split('/').at(-1) ?? '',
            'Never restore this content',
          ),
        })
        .catch(() => {})
    },
  )
  await connect(page)
  await page.locator('.mail-row').first().click()
  await expect(page.getByText(/Loading message content/)).toBeVisible()
  await (
    await source(page)
  )
    .getByRole('button', { name: 'Disconnect Gmail / use mock' })
    .click()
  await expect(page.getByText('96 messages', { exact: true })).toBeVisible()
  release()
  await expect(page.locator('.reader-text')).toHaveCount(0)
  await expect(page.getByText('Never restore this content')).toHaveCount(0)
})

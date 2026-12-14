import { expect, test } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { mockGoogle } from './fixtures/google'
import { source } from './fixtures/workspaceControls'

for (const width of [320, 390, 768, 1440])
  test(`formatted HTML is isolated, aligned and loads images only by choice at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    const google = await mockGoogle(page)
    const external: string[] = []
    await page.route('https://images.example.test/**', async (route) => {
      expect(route.request().headers().referer).toBeUndefined()
      external.push(new URL(route.request().url()).pathname)
      await route.fulfill({
        status: 200,
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="80"><rect width="500" height="80" fill="#a3ff3f"/></svg>',
      })
    })
    await page
      .context()
      .route('https://links.example.test/**', async (route) => {
        expect(route.request().headers().referer).toBeUndefined()
        external.push('link')
        await route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: '<h1>synthetic destination</h1>',
        })
      })
    const html = `<html><head><style>.unexpected{background:url(https://images.example.test/css)}</style></head><body>
      <table bgcolor="#ffffff" align="center" width="500"><tr><td style="text-align:right;color:#111!important;background-color:white!important"><h1 style="color:#1146aa">Learning offer</h1><p>₹1,499 by 30 November</p>
      <a href="https://links.example.test/lesson">View lesson</a>
      <a href="javascript:alert(1)">Blocked link</a>
      <img src="https://images.example.test/banner.png" alt="Course banner" width="500" srcset="https://images.example.test/alternate 1x" onload="parent.readerAttack=true">
      <img src="https://images.example.test/pixel" width="1" height="1">
      <base href="https://images.example.test/"><meta http-equiv="refresh" content="0;url=https://images.example.test/jump">
      <iframe src="https://images.example.test/frame"></iframe><object data="https://images.example.test/object"></object>
      <form action="https://images.example.test/form"><input autofocus></form>
      <svg onload="parent.readerAttack=true"><image href="https://images.example.test/svg"/></svg>
      <math><mtext>Hidden foreign content</mtext></math>
      <a href="data:text/html,blocked">Data</a><a href="https://user:pass@example.test/">Credentials</a>
      <div style="background:url(https://images.example.test/bg);list-style-image:url(https://images.example.test/list)">Terms</div>
      <script>parent.readerAttack=true</script></td></tr></table></body></html>`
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
              body: { data: Buffer.from(html).toString('base64url') },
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
    await expect(
      page.getByText(/2 of 3 selected messages loaded/),
    ).toBeVisible()
    await page.keyboard.press('Escape')
    await page.locator('.mail-row').first().click()
    await expect(
      page.getByRole('combobox', { name: 'Message text view' }),
    ).toHaveValue('formatted')
    const frame = page.frameLocator('iframe.reader-formatted')
    await expect(
      frame.getByRole('heading', { name: 'Learning offer' }),
    ).toBeVisible()
    const cell = frame.locator('td')
    async function checkPalette(dark: boolean) {
      const colors = await cell.evaluate((node) => {
        const style = getComputedStyle(node)
        const canvas = document.createElement('canvas').getContext('2d')!
        function luminance(color: string) {
          canvas.fillStyle = color
          canvas.fillRect(0, 0, 1, 1)
          const [r, g, b] = Array.from(
            canvas.getImageData(0, 0, 1, 1).data,
            (byte) => (byte / 255) ** 2.2,
          )
          return 0.2126 * r + 0.7152 * g + 0.0722 * b
        }
        const bg = luminance(style.backgroundColor)
        const headings = node.querySelectorAll('h1,a[href]')
        return {
          bg,
          fg: [
            style.color,
            ...Array.from(headings, (e) => getComputedStyle(e).color),
          ].map(luminance),
          overflow: document.documentElement.scrollWidth > innerWidth,
        }
      })
      expect(colors.overflow).toBe(false)
      expect(colors.bg < 0.2).toBe(dark)
      for (const fg of colors.fg)
        expect(
          (Math.max(colors.bg, fg) + 0.05) / (Math.min(colors.bg, fg) + 0.05),
        ).toBeGreaterThan(4.5)
    }
    await checkPalette(true)
    for (const scheme of ['light', 'dark']) {
      await page.evaluate((value) => {
        document.documentElement.style.colorScheme = value
      }, scheme)
      await expect(async () => checkPalette(scheme === 'dark')).toPass({
        timeout: 2000,
      })
    }
    await mkdir('output/playwright', { recursive: true })
    await page.screenshot({ path: `output/playwright/formatted-${width}.png` })
    await expect(frame.getByText('₹1,499 by 30 November')).toBeVisible()
    expect(
      await frame
        .locator('td')
        .evaluate((element) => getComputedStyle(element).textAlign),
    ).toBe('right')
    await expect(frame.getByRole('link', { name: 'Blocked link' })).toHaveCount(
      0,
    )
    expect(external).toEqual([])
    expect(
      await page.evaluate(() => Reflect.get(window, 'readerAttack')),
    ).toBeUndefined()
    await expect(
      frame.locator(
        'body :is(script,iframe,object,svg,math,form,input,base,meta,[onload],[srcset])',
      ),
    ).toHaveCount(0)
    await expect(frame.getByRole('link')).toHaveCount(1)
    const popupPromise = page.waitForEvent('popup')
    await frame.getByRole('link', { name: 'View lesson' }).click()
    const popup = await popupPromise
    await expect(
      popup.getByRole('heading', { name: 'synthetic destination' }),
    ).toBeVisible()
    expect(await popup.evaluate(() => window.opener)).toBeNull()
    await popup.close()
    expect(external).toContain('link')
    expect(external).toEqual(['link'])
    await page.getByRole('button', { name: /Load remote images/ }).click()
    await expect(
      frame.getByRole('img', { name: 'Course banner' }),
    ).toBeVisible()
    await expect
      .poll(() => external.filter((item) => item === '/banner.png').length)
      .toBe(1)
    await page.screenshot({
      path: `output/playwright/formatted-images-${width}.png`,
    })
    expect(google.writes).toEqual([])
    expect(
      await page.evaluate(() =>
        JSON.stringify({
          local: { ...localStorage },
          session: { ...sessionStorage },
        }),
      ),
    ).not.toContain('Learning offer')
    await page.getByRole('button', { name: 'Close message' }).click()
    await expect(page.locator('iframe.reader-formatted')).toHaveCount(0)
    await page.locator('.mail-row').nth(1).click()
    await expect(
      page.getByRole('button', { name: /Load remote images/ }),
    ).toBeVisible()
    await expect(frame.locator('img')).toHaveCount(0)
    expect(external).toEqual(['link', '/banner.png'])
  })

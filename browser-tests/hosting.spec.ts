import { expect, test } from '@playwright/test'

// Runs against Cloudflare's local runtime, which reads the real host settings.
test('every page carries the security headers', async ({ request }) => {
  for (const path of ['/', '/app', '/app/settings', '/unknown']) {
    const response = await request.get(path)
    expect(response.status(), path).toBe(200)
    const headers = response.headers()
    expect(headers['content-type']).toContain('text/html')
    expect(headers['content-security-policy']).toContain(
      "frame-ancestors 'none'",
    )
    expect(headers['content-security-policy']).toContain("default-src 'none'")
    // Anything stricter stops Google's sign-in window from answering.
    expect(headers['cross-origin-opener-policy']).toBe(
      'same-origin-allow-popups',
    )
    expect(headers['x-frame-options']).toBe('DENY')
    expect(headers['x-content-type-options']).toBe('nosniff')
    expect(headers['strict-transport-security']).toContain('max-age=')
    expect(headers['x-robots-tag']).toBe('noindex')
    expect(headers['cache-control']).toContain('must-revalidate')
  }
})

test('a missing file is never cached under its name', async ({ request }) => {
  // The host answers with the page. Caching that would break a rollback.
  const response = await request.get('/assets/missing-abc123.js')
  expect(response.headers()['cache-control']).toContain('must-revalidate')
})

test('the host does not publish its own settings', async ({ request }) => {
  for (const path of ['/_headers', '/wrangler.jsonc', '/.env', '/.env.local']) {
    const body = await (await request.get(path)).text()
    expect(body, path).toContain('<div id="root">')
    expect(body, path).not.toMatch(/VITE_|Strict-Transport|compatibility_date/)
  }
})

test('another site cannot frame the app', async ({ page, baseURL }) => {
  await page.route('http://attacker.example.test/', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<iframe src="${baseURL}/app"></iframe>`,
    }),
  )
  const app = page.frameLocator('iframe').locator('#root')
  await page.goto('http://attacker.example.test/')
  await page.waitForTimeout(1000)
  await expect(app).toHaveCount(0)
  // Without the two framing headers the same page does load.
  await page.route(baseURL + '/app', async (route) => {
    const response = await route.fetch()
    const headers = { ...response.headers() }
    delete headers['x-frame-options']
    delete headers['content-security-policy']
    await route.fulfill({ response, headers })
  })
  await page.reload()
  await expect(app).toHaveCount(1)
})

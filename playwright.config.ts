import { defineConfig } from '@playwright/test'
// Keep optional browser binaries inside the project, not in the host profile.
process.env.PLAYWRIGHT_BROWSERS_PATH ??= './.cache/ms-playwright'
export default defineConfig({
  testDir: './browser-tests',
  // The policy exists only in the built page. The preview config runs it.
  // Sending is off by default, so send.spec has its own config and server.
  testIgnore: ['**/security.spec.ts', '**/send.spec.ts'],
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  outputDir: 'output/playwright/runs',
  use: {
    baseURL: 'http://127.0.0.1:4101',
    browserName: 'chromium',
    headless: true,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4101 --strictPort',
    url: 'http://127.0.0.1:4101',
    reuseExistingServer: !process.env.CI,
    env: { VITE_GOOGLE_CLIENT_ID: 'browser-test-public-client' },
  },
})

import { defineConfig } from '@playwright/test'
import base from './playwright.config'
// The only suite with sending switched on. Google and Gmail are always fake.
export default defineConfig({
  ...base,
  outputDir: 'output/playwright/send-runs',
  testIgnore: [],
  testMatch: '**/send.spec.ts',
  use: { ...base.use, baseURL: 'http://127.0.0.1:4103' },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4103 --strictPort',
    url: 'http://127.0.0.1:4103',
    reuseExistingServer: false,
    env: {
      VITE_GOOGLE_CLIENT_ID: 'browser-test-public-client',
      VITE_GMAIL_SEND: 'on',
    },
  },
})

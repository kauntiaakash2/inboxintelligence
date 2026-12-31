import { defineConfig } from '@playwright/test'
import base from './playwright.config'
// Runs the built app in Cloudflare's local runtime. It needs no account and
// publishes nothing. Build first.
export default defineConfig({
  ...base,
  outputDir: 'output/playwright/cloudflare-runs',
  testIgnore: [],
  testMatch: [
    '**/hosting.spec.ts',
    '**/security.spec.ts',
    '**/landing.spec.ts',
    '**/gmail.spec.ts',
    '**/restore.spec.ts',
    '**/formatted.spec.ts',
  ],
  use: { ...base.use, baseURL: 'http://127.0.0.1:4104' },
  webServer: {
    command:
      'npx --yes wrangler@4.177.0 dev --ip 127.0.0.1 --port 4104 --show-interactive-dev-session=false',
    url: 'http://127.0.0.1:4104',
    reuseExistingServer: false,
    env: { WRANGLER_SEND_METRICS: 'false' },
  },
})

import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import type { Plugin } from 'vite'
import { contentSecurityPolicy } from './src/services/contentSecurityPolicy.ts'
import { hostingHeaders } from './src/services/hostingHeaders.ts'
const securityPolicy: Plugin = {
  name: 'content-security-policy',
  apply: 'build',
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: '_headers',
      source: hostingHeaders,
    })
  },
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: contentSecurityPolicy,
      },
      injectTo: 'head-prepend',
    },
  ],
}
export default defineConfig({
  plugins: [react(), tailwindcss(), securityPolicy],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  test: {
    include: ['src/tests/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
    setupFiles: './src/tests/setup.ts',
    css: false,
    coverage: {
      provider: 'v8',
      include: [
        'src/features/**/*.ts',
        'src/domain/**/*.ts',
        'src/hooks/**/*.ts',
        'src/services/**/*.ts',
        'src/repositories/**/*.ts',
        'src/components/**/*.tsx',
      ],
      thresholds: { lines: 80, functions: 80, branches: 75, statements: 80 },
    },
  },
})

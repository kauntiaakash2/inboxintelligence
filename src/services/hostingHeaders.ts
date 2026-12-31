import { contentSecurityPolicy } from './contentSecurityPolicy.ts'

/**
 * Written to dist/_headers, which Cloudflare reads and does not publish.
 * Files keep Cloudflare's default caching, which rechecks every time. A longer
 * time could store this page under a missing script's name and break a rollback.
 */
export const hostingHeaders = [
  '/*',
  // Only a header can stop other sites from framing the app.
  `  Content-Security-Policy: ${contentSecurityPolicy}; frame-ancestors 'none'`,
  // Google's sign-in window must be able to answer this page.
  '  Cross-Origin-Opener-Policy: same-origin-allow-popups',
  '  Permissions-Policy: camera=(), geolocation=(), microphone=(), payment=(), usb=()',
  '  Referrer-Policy: strict-origin-when-cross-origin',
  '  Strict-Transport-Security: max-age=31536000',
  '  X-Content-Type-Options: nosniff',
  '  X-Frame-Options: DENY',
  '  X-Robots-Tag: noindex',
  '',
].join('\n')

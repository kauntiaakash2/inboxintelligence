// Added to the built page only. The development server needs inline modules.
// The isolated email frame inherits this policy, so it needs inline styles and
// https images here. Its own stricter policy blocks images until you allow them.
// frame-ancestors works only as an HTTP header, so the host must send that one.
export const contentSecurityPolicy = [
  "default-src 'none'",
  "script-src 'self' https://accounts.google.com/gsi/client",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
  "img-src 'self' data: https:",
  "font-src 'self'",
  "connect-src 'self' https://gmail.googleapis.com https://oauth2.googleapis.com https://accounts.google.com/gsi/",
  'frame-src https://accounts.google.com/gsi/',
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

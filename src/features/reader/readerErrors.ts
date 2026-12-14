const descriptions = {
  unauthorized:
    'Gmail access expired or was revoked. Connect again explicitly.',
  forbidden:
    'Gmail refused this message request. Check your read-only access before trying again.',
  not_found: 'This message is unavailable or no longer accessible.',
  rate_limited:
    'Google is limiting message requests. Wait before trying again.',
  unavailable: 'Gmail is temporarily unavailable. Try again later.',
  network:
    'The message could not be reached. Check your connection and try again.',
  malformed:
    'This message has invalid or unsupported MIME data. No unsafe content was displayed.',
  oversized:
    'This message exceeds the reader safety limits. No partial body was displayed.',
  charset:
    'This message uses an unsupported character encoding or invalid text bytes.',
} as const
export type ReaderErrorCode = keyof typeof descriptions
export class ReaderError extends Error {
  constructor(readonly code: ReaderErrorCode) {
    super(descriptions[code])
    this.name = 'ReaderError'
  }
}
export function safeReaderError(error: unknown) {
  return error instanceof ReaderError
    ? error.message
    : 'The message could not be read safely. Try again later.'
}

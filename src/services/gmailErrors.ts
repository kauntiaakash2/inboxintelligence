export type GmailErrorCode =
  | 'unauthorized'
  | 'forbidden'
  | 'rate_limited'
  | 'unavailable'
  | 'malformed'
  | 'network'
  | 'timeout'
  | 'oversized'
  | 'missing'
  | 'invalid_cursor'
  | 'repeated_cursor'
  | 'excluded'
  | 'cancelled'
const descriptions: Record<GmailErrorCode, string> = {
  timeout: 'Gmail took too long to respond. Try again later.',
  oversized: 'A Gmail response exceeded the metadata size limit.',
  missing: 'This message is no longer available.',
  invalid_cursor: 'The saved Gmail page could not be resumed.',
  repeated_cursor: 'Gmail returned a repeated page.',
  excluded: 'This message is outside the selected folders.',
  cancelled: 'The mailbox request was cancelled.',
  unauthorized:
    'Gmail authorization expired or was revoked. Connect again to continue.',
  forbidden:
    'Gmail access was refused. Check the granted permission and Gmail API configuration.',
  rate_limited: 'Google is limiting requests. Wait before refreshing again.',
  unavailable: 'Gmail is temporarily unavailable. Try refreshing later.',
  malformed:
    'Some Gmail metadata could not be validated. No unsafe message data was displayed.',
  network: 'Gmail could not be reached. Check your connection and refresh.',
}
export class GmailError extends Error {
  constructor(
    readonly code: GmailErrorCode,
    readonly retryAfterMs = 0,
    readonly transient = false,
    readonly dailyQuota = false,
  ) {
    super(descriptions[code])
    this.name = 'GmailError'
  }
}
export function safeGmailError(error: unknown): string {
  return error instanceof GmailError
    ? error.message
    : 'Gmail metadata could not load. Try refreshing or reconnecting.'
}

import type { ReaderPresentation } from '../../domain/messageContent'
import type { ReaderErrorCode } from './readerErrors'

/** Explicit structural allowlist. Never add free text, URLs, IDs or errors here. */
export interface ReaderStructure {
  outcome: 'parsed' | 'failed'
  httpStatus: number
  responseSize: 'unknown' | 'under_64k' | 'under_1m' | 'under_8m' | 'over_limit'
  partCount: number
  maxDepth: number
  plainCandidates: number
  htmlCandidates: number
  decodedCharacters: number
  cssRuleCount: number
  invisiblePaddingRuns: number
  invisiblePaddingCharacters: number
  longTrackingUrlCount: number
  selected: 'plain' | 'html' | 'mixed' | 'none'
  reason: ReaderPresentation['reason'] | 'none'
  failure: ReaderErrorCode | 'none'
}

export const emptyReaderStructure = (): ReaderStructure => ({
  outcome: 'failed',
  httpStatus: 0,
  responseSize: 'unknown',
  partCount: 0,
  maxDepth: 0,
  plainCandidates: 0,
  htmlCandidates: 0,
  decodedCharacters: 0,
  cssRuleCount: 0,
  invisiblePaddingRuns: 0,
  invisiblePaddingCharacters: 0,
  longTrackingUrlCount: 0,
  selected: 'none',
  reason: 'none',
  failure: 'none',
})

export function responseSizeBucket(
  bytes: number,
): ReaderStructure['responseSize'] {
  if (!Number.isFinite(bytes) || bytes < 0) return 'unknown'
  if (bytes > 8 * 1024 * 1024) return 'over_limit'
  if (bytes < 64 * 1024) return 'under_64k'
  if (bytes < 1024 * 1024) return 'under_1m'
  return 'under_8m'
}

function count(value: number, maximum: number) {
  return Number.isSafeInteger(value) && value >= 0 && value <= maximum
    ? value
    : 0
}
function choice<T extends string>(
  value: T,
  options: readonly T[],
  fallback: T,
): T {
  return options.includes(value) ? value : fallback
}
/** Rebuild from literals: additional runtime object properties never reach the clipboard. */
export function serializeReaderStructure(record: ReaderStructure): string {
  return JSON.stringify(
    {
      outcome: choice(record.outcome, ['parsed', 'failed'], 'failed'),
      httpStatus: count(record.httpStatus, 599),
      responseSize: choice(
        record.responseSize,
        ['unknown', 'under_64k', 'under_1m', 'under_8m', 'over_limit'],
        'unknown',
      ),
      partCount: count(record.partCount, 200),
      maxDepth: count(record.maxDepth, 16),
      plainCandidates: count(record.plainCandidates, 200),
      htmlCandidates: count(record.htmlCandidates, 200),
      decodedCharacters: count(record.decodedCharacters, 1024 * 1024),
      cssRuleCount: count(record.cssRuleCount, 1024),
      invisiblePaddingRuns: count(record.invisiblePaddingRuns, 1024),
      invisiblePaddingCharacters: count(
        record.invisiblePaddingCharacters,
        1024 * 1024,
      ),
      longTrackingUrlCount: count(record.longTrackingUrlCount, 2),
      selected: choice(
        record.selected,
        ['plain', 'html', 'mixed', 'none'],
        'none',
      ),
      reason: choice(
        record.reason,
        [
          'plain_preferred',
          'html_fallback',
          'contaminated_plain',
          'plain_html_unavailable',
          'plain_html_incomplete',
          'presentation_artifacts',
          'plain_cleaned',
          'mixed',
          'none',
        ],
        'none',
      ),
      failure: choice(
        record.failure,
        [
          'unauthorized',
          'forbidden',
          'not_found',
          'rate_limited',
          'unavailable',
          'network',
          'malformed',
          'oversized',
          'charset',
          'none',
        ],
        'none',
      ),
    },
    null,
    2,
  )
}

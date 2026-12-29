import { vi } from 'vitest'
import type { CacheReader } from '../services/restoreInbox'

type Row = Awaited<ReturnType<CacheReader['read']>>[number]
type Summary = Awaited<ReturnType<CacheReader['summary']>>
type Indexed = Extract<Row, { state: 'indexed' }>
const newest = Date.UTC(2026, 10, 2)

export function cachedRow(
  n: number,
  overrides: Partial<Indexed> = {},
): Indexed {
  return {
    partition: 'a'.repeat(64),
    id: 'm' + String(n).padStart(4, '0'),
    state: 'indexed',
    senderName: 'Synthetic Sender',
    senderAddress: 'sender@example.test',
    subject: 'Saved message ' + n,
    internalMs: newest - n * 60000,
    labels: ['INBOX'],
    fetchedAt: newest,
    ...overrides,
  }
}
export function cacheSummary(
  indexed: number,
  overrides: Partial<Summary> = {},
): Summary {
  return {
    listAttempts: 0,
    retryable: 0,
    reason: null,
    retryAfterMs: null,
    restarts: 0,
    discovered: indexed,
    indexed,
    failed: 0,
    pending: 0,
    oldest: indexed ? newest : null,
    newest: indexed ? newest : null,
    duplicates: 0,
    state: 'completed',
    stop: 'exhausted',
    limit: 5000,
    reservations: indexed,
    ...overrides,
  }
}
/** Pages like MailCache.read: newest first, strictly before the cursor. */
export function fakeCache(total: number) {
  const rows = Array.from({ length: total }, (_, n) => cachedRow(n))
  return {
    read: vi.fn<CacheReader['read']>(async (take = 100, before) => {
      const start = before
        ? rows.findIndex((row) => row.id === before.id) + 1
        : 0
      return rows.slice(start, start + take)
    }),
    summary: vi.fn<CacheReader['summary']>(async () => cacheSummary(total)),
  }
}

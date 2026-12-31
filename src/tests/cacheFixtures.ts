import { vi } from 'vitest'
import type { CacheReader } from '../services/restoreInbox'
import type { Progress } from '../repositories/historicalSync'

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
    updatedAt: newest,
    history: null,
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

export function importProgress(
  indexed: number,
  overrides: Partial<Progress> = {},
): Progress {
  const { oldest: _oldest, newest: _newest, ...status } = cacheSummary(indexed)
  void _oldest
  void _newest
  return {
    ...status,
    state: 'importing',
    stop: 'open',
    recoveredInterruptedRun: false,
    list: 1,
    metadata: indexed,
    responses: indexed + 1,
    retries: 0,
    active: 0,
    peak: 4,
    discoveryMs: 1,
    metadataMs: 1,
    storageMs: 1,
    firstBatchMs: 1,
    elapsedMs: 1,
    ...overrides,
  }
}

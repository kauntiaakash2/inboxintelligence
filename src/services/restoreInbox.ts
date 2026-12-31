import type { ClassifiedMessage } from '../domain/models'
import { classify } from '../features/classification/classify'
import type { GmailCacheBridge } from '../repositories/gmailCacheBridge'
import { hydrateMetadata } from '../repositories/gmailMetadata'
import { CacheError } from '../repositories/mailCache/contracts'

export type CacheReader = Pick<
  Awaited<ReturnType<GmailCacheBridge['workspace']>>,
  'read' | 'summary'
>
export interface Restored {
  messages: ClassifiedMessage[]
  /** Null until the full partition has been counted. */
  coverage: Awaited<ReturnType<CacheReader['summary']>> | null
  complete: boolean
  firstBatchMs: number
  totalMs: number | null
}
const batch = 100
// Every publish re-renders the inbox, so later batches are grouped.
const publishEvery = 1000

/** Reads saved metadata only. Never contacts Gmail or changes a record. */
export async function restoreInbox(
  cache: CacheReader,
  signal: AbortSignal,
  publish: (restored: Restored) => void,
  now: () => number = () => performance.now(),
) {
  const start = now()
  const messages: ClassifiedMessage[] = []
  let before: { internalMs: number; id: string } | undefined
  async function next() {
    const rows = await cache.read(batch, before)
    signal.throwIfAborted()
    for (const row of rows) {
      if (row.state !== 'indexed') throw new CacheError('invalid')
      const message = hydrateMetadata(row)
      messages.push({ ...message, classification: classify(message) })
      before = { internalMs: row.internalMs, id: row.id }
    }
    return rows.length === batch
  }
  let more = await next()
  const firstBatchMs = now() - start
  const report = (coverage: Restored['coverage'], complete: boolean) => {
    signal.throwIfAborted()
    publish({
      messages: [...messages],
      coverage,
      complete,
      firstBatchMs,
      totalMs: complete ? now() - start : null,
    })
  }
  // Show the first batch before the slower scan of the whole partition.
  report(null, false)
  signal.throwIfAborted()
  const coverage = await cache.summary()
  while (more) {
    more = await next()
    if (more && messages.length % publishEvery === 0) report(coverage, false)
  }
  report(coverage, true)
}

const day = (value: number) =>
  new Date(value).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
export function describeRestored({ messages, coverage, complete }: Restored) {
  if (!coverage) return `${messages.length} saved messages loaded so far.`
  if (complete && !coverage.discovered) return 'No saved messages yet.'
  const parts = [
    `${messages.length} of ${coverage.indexed} saved messages loaded; ${coverage.failed} failed, ${coverage.pending} pending.`,
  ]
  if (!coverage.state.startsWith('completed')) parts.push('Import incomplete.')
  else if (coverage.stop === 'cap')
    parts.push('The import limit was reached. More messages may exist.')
  else parts.push('The import reached the end of the listing.')
  if (coverage.oldest !== null && coverage.newest !== null) {
    const from = day(coverage.oldest)
    const to = day(coverage.newest)
    parts.push(
      `Saved ${from === to ? from : `${from} – ${to}`}. ${coverage.history?.checkedAt ? `Checked for changes ${day(coverage.history.checkedAt)}.` : 'Labels, read status and deletions may be out of date.'}`,
    )
  }
  return parts.join(' ')
}

import type { ClassifiedMessage } from '../domain/models'
import { classify } from '../features/classification/classify'
import type { GmailCacheBridge } from '../repositories/gmailCacheBridge'
import { hydrateMetadata } from '../repositories/gmailMetadata'
import type { Restored } from './restoreInbox'

export type ImportRunner = Pick<
  Awaited<ReturnType<GmailCacheBridge['workspace']>>,
  'run'
>
type Coverage = NonNullable<Restored['coverage']>
// Commits arrive every few messages. Each publish re-renders the inbox.
const publishMs = 1000

/** Runs one import and shows messages only after they are saved. */
export async function importMessages(
  cache: ImportRunner,
  base: Restored,
  options: {
    signal: AbortSignal
    retryFailures?: boolean
    publish: (restored: Restored) => void
  },
) {
  const byId = new Map<string, ClassifiedMessage>(
    base.messages.map((message) => [message.id, message]),
  )
  let coverage = base.coverage
  let oldest = coverage?.oldest ?? null
  let newest = coverage?.newest ?? null
  let timer: ReturnType<typeof setTimeout> | undefined
  function flush() {
    clearTimeout(timer)
    timer = undefined
    options.publish({
      ...base,
      messages: [...byId.values()],
      coverage: coverage && { ...coverage, oldest, newest },
      // The restore timing no longer describes these messages.
      totalMs: null,
    })
  }
  const later = () => {
    timer ??= setTimeout(flush, publishMs)
  }
  try {
    const result = await cache.run({
      signal: options.signal,
      retryFailures: options.retryFailures,
      committed: (rows) => {
        for (const row of rows) {
          const message = hydrateMetadata(row)
          byId.set(row.id, { ...message, classification: classify(message) })
          oldest = Math.min(oldest ?? row.fetchedAt, row.fetchedAt)
          newest = Math.max(newest ?? row.fetchedAt, row.fetchedAt)
        }
        later()
      },
      progress: (event) => {
        coverage = { ...event, oldest, newest }
        later()
      },
    })
    coverage = { ...result, oldest, newest }
    return result
  } finally {
    flush()
  }
}

const when = (value: number) =>
  new Date(value).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
const restart =
  'Choose Clear current cache, then allow storage again to start over.'

/** Chooses the one main import action and explains the saved job state. */
export function describeImport(
  job: Coverage,
  running: boolean,
): {
  action: 'start' | 'pause' | 'resume' | 'retry' | null
  cancel: boolean
  text: string
} {
  const wait =
    job.retryAfterMs === null
      ? null
      : `Gmail asked the app to wait until ${when(job.retryAfterMs)}.`
  if (running)
    return {
      action: 'pause',
      cancel: true,
      text: wait ?? 'Importing. Keep this page open.',
    }
  switch (job.state) {
    case 'preparing':
      return {
        action: 'start',
        cancel: false,
        text: 'Nothing imported yet.',
      }
    case 'completed':
      return {
        action: null,
        cancel: false,
        text:
          job.stop === 'cap'
            ? `Import finished at your limit of ${job.limit}. More messages may exist. For a different limit: ${restart}`
            : 'Import finished. It reached the end of the listing.',
      }
    case 'completedWithFailures':
      return {
        action: job.retryable && job.reservations < 20000 ? 'retry' : null,
        cancel: false,
        text: [
          job.stop === 'cap'
            ? `Import finished at your limit of ${job.limit}, with failures.`
            : 'Import finished with failures.',
          job.retryable
            ? `${job.retryable} of ${job.failed} can be retried.`
            : 'The failed messages cannot be retried.',
          wait,
        ]
          .filter(Boolean)
          .join(' '),
      }
    case 'cancelled':
      return {
        action: null,
        cancel: false,
        text: `Import cancelled. Saved messages were kept. ${restart}`,
      }
    case 'failed':
      if (job.reason === 'budget')
        return {
          action: null,
          cancel: false,
          text: `Import stopped at its request limit. ${restart}`,
        }
      if (job.reason === 'invalidPage')
        return {
          action: null,
          cancel: false,
          text: `Gmail returned a listing the app could not continue. ${restart}`,
        }
      return {
        action: 'resume',
        cancel: true,
        text:
          job.reason === 'permission'
            ? 'Gmail refused access. Check the permission you granted, then resume.'
            : job.reason === 'quota'
              ? `Gmail's request quota was reached. ${wait ?? 'Try again later.'}`
              : 'The connection to Gmail failed. Resume to continue.',
      }
    default:
      return {
        action: 'resume',
        cancel: true,
        text: wait ?? 'Import paused. Resume to continue where it stopped.',
      }
  }
}

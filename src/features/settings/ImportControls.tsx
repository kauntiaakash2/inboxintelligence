import type { useMailboxCache } from '../../hooks/useMailboxCache'
import { describeRefresh } from '../../services/describeRefresh'
import { describeImport } from '../../services/importMessages'

const labels = {
  start: 'Start import',
  pause: 'Pause import',
  resume: 'Resume import',
  retry: 'Retry failed messages',
}

export function ImportControls({
  cache,
}: {
  cache: ReturnType<typeof useMailboxCache>
}) {
  const { restored, importing, refreshing, busy } = cache
  const job = restored?.coverage
  if (!job) return null
  const { action, cancel, text } = describeImport(job, importing)
  const changes = describeRefresh(job)
  const finished = /^(completed|cancelled)/.test(job.state)
  function run() {
    if (action === 'pause') cache.pauseImport()
    else void cache.startImport(action === 'retry')
  }
  return (
    <div className="import-controls" role="group" aria-label="Gmail import">
      <h3>Gmail import</h3>
      <p role="status">
        {refreshing ? 'Checking Gmail for changes. Keep this page open.' : text}
      </p>
      {changes && !refreshing && <p>{changes.text}</p>}
      <dl>
        <div>
          <dt>Saved</dt>
          <dd>{job.indexed}</dd>
        </div>
        <div>
          <dt>Pending</dt>
          <dd>{job.pending}</dd>
        </div>
        <div>
          <dt>Failed</dt>
          <dd>{job.failed}</dd>
        </div>
        <div>
          <dt>Found so far</dt>
          <dd>
            {job.discovered} (limit {job.limit})
          </dd>
        </div>
      </dl>
      {job.state !== 'preparing' && (
        <p>
          {finished ? 'Finished' : 'Last activity'}{' '}
          <time dateTime={new Date(job.updatedAt).toISOString()}>
            {new Date(job.updatedAt).toLocaleString()}
          </time>
        </p>
      )}
      {action === 'start' && (
        <p>
          Saves sender, subject, date and label details for up to {job.limit} of
          your newest messages in this browser. Spam and Trash are skipped.
          Message bodies are not requested.
        </p>
      )}
      <div className="cache-actions">
        {changes && (
          <button
            className="button"
            disabled={busy || importing || !restored.complete}
            onClick={() =>
              refreshing
                ? cache.pauseImport()
                : void cache.checkChanges(changes.recheck)
            }
          >
            {refreshing
              ? 'Stop checking'
              : changes.recheck
                ? 'Run full recheck'
                : 'Check for changes'}
          </button>
        )}
        {action && (
          <button
            className="button"
            disabled={busy || refreshing || (!importing && !restored.complete)}
            onClick={run}
          >
            {labels[action]}
          </button>
        )}
        {cancel && (
          <button
            className="button"
            disabled={busy}
            onClick={() => {
              if (
                window.confirm(
                  'Cancel this import for good? Saved messages are kept. It cannot be resumed.',
                )
              )
                void cache.cancelImport()
            }}
          >
            Cancel import
          </button>
        )}
      </div>
    </div>
  )
}

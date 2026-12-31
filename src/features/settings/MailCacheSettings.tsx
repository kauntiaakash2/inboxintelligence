import { useRef } from 'react'
import { ImportControls } from './ImportControls'
import type { useMailboxCache } from '../../hooks/useMailboxCache'
import type {
  AuthorizationState,
  GmailAuthorization,
} from '../../services/gmailAuthorization'

export function MailCacheSettings({
  cache,
  auth,
  authorization,
}: {
  cache: ReturnType<typeof useMailboxCache>
  auth: AuthorizationState
  authorization: GmailAuthorization
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { status, notice, busy, perform, restored } = cache
  const live = auth.status === 'connected'
  function remove(action: 'clear' | 'clear-all' | 'disconnect-delete') {
    const scope =
      action === 'clear-all' ? 'every mailbox in this browser' : 'this mailbox'
    if (
      window.confirm(
        'Delete local metadata and consent for ' +
          scope +
          '? This cannot be undone. Gmail is unchanged.' +
          (action === 'disconnect-delete'
            ? ' You will disconnect even if deletion fails.'
            : ''),
      )
    )
      void perform(action)
  }
  return (
    <section
      className="panel cache-settings"
      aria-label="Local mailbox storage"
    >
      <h2>Local mailbox storage</h2>
      <div role="status">
        {busy ? (
          'Checking local storage…'
        ) : status ? (
          <p>
            Cache unlocked until {new Date(status.expiresAt).toLocaleString()}.
            Import limit: {status.limit}. No automatic renewal or import.
          </p>
        ) : (
          <p>Session only. Any retained cache stays locked until verified.</p>
        )}
        {notice && <p>{notice}</p>}
        {restored &&
          restored.totalMs !== null &&
          restored.messages.length > 0 && (
            <p className="restore-timing">
              {restored.messages.length} saved messages restored. First batch{' '}
              {Math.round(restored.firstBatchMs)} ms, all{' '}
              {Math.round(restored.totalMs)} ms.
            </p>
          )}
        {!live && <p>{auth.message}</p>}
      </div>
      {status && <ImportControls cache={cache} />}
      <div className="cache-actions">
        {live && !status && !busy && (
          <>
            <button
              className="button"
              onClick={() => dialog.current?.showModal()}
            >
              Review local storage
            </button>
            <button className="button" onClick={() => void perform('restore')}>
              Unlock existing cache
            </button>
          </>
        )}
        {status && (
          <>
            <button
              className="button"
              disabled={busy}
              onClick={() => void perform('renew')}
            >
              Renew for 30 days
            </button>
            <button
              className="button"
              disabled={busy}
              onClick={() => void perform('lock')}
            >
              Lock cache
            </button>
            <button
              className="button"
              disabled={busy}
              onClick={() => remove('clear')}
            >
              Clear current cache
            </button>
            <button
              className="button"
              disabled={busy}
              onClick={() => remove('disconnect-delete')}
            >
              Disconnect and delete
            </button>
          </>
        )}
        <button
          className="button"
          disabled={busy}
          onClick={() => remove('clear-all')}
        >
          Clear all mailbox data
        </button>
      </div>
      {live && (
        <>
          <p>
            Disconnecting locks retained data. Revoking Google access also
            disconnects you. Neither deletes local data.
          </p>
          <div className="cache-actions">
            <button
              className="button"
              onClick={() => void authorization.disconnect(false)}
            >
              Disconnect only
            </button>
            <button
              className="button"
              onClick={() => void authorization.disconnect()}
            >
              Revoke Google access
            </button>
          </div>
        </>
      )}
      <dialog ref={dialog} aria-labelledby="cache-heading" className="panel">
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const limit = Number(new FormData(event.currentTarget).get('limit'))
            if (
              !live ||
              busy ||
              status ||
              !Number.isInteger(limit) ||
              limit < 1 ||
              limit > 5000
            )
              return
            dialog.current?.close()
            void perform('enable', limit)
          }}
        >
          <h2 id="cache-heading">Save metadata in this browser?</h2>
          <p>
            Allow sender names and addresses, subjects, timestamps, supported
            labels, message IDs, sync progress and Gmail’s change marker, plus
            category changes you make, to be stored for 30 days. Bodies,
            snippets, attachments and OAuth tokens stay out of the cache.
          </p>
          <p>
            Use session only on shared devices. Disconnect locks stored data.
            Renewal is manual. Expired data is cleaned up when the app runs.
          </p>
          <label>
            Historical import limit
            <input
              name="limit"
              type="number"
              required
              min="1"
              max="5000"
              step="1"
              defaultValue="100"
            />
          </label>
          <p>
            1–5,000 messages. This does not start an import. You start it
            yourself next, and can pause or cancel it.
          </p>
          <div className="cache-actions">
            <button
              type="button"
              className="button"
              onClick={() => dialog.current?.close()}
            >
              Stay session only
            </button>
            <button className="button" type="submit">
              Allow local storage
            </button>
          </div>
        </form>
      </dialog>
    </section>
  )
}

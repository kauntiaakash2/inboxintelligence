import { Image as ImageIcon } from 'lucide-react'
import { useSyncExternalStore, useState } from 'react'
import type { MessageContent } from '../../domain/messageContent'
import type { ReaderState, ReaderNotice } from '../../domain/messageContent'
import type { ReaderMetrics } from '../../services/readerInstrumentation'
import {
  serializeReaderStructure,
  type ReaderStructure,
} from './readerStructure'
const descriptions: Record<ReaderNotice, string> = {
  out_of_line:
    'Readable content is stored as a separate attachment body. Attachment-byte retrieval is not supported yet.',
  attachments_only:
    'This message contains attachment content only. Downloads and previews are not supported yet.',
  unsupported_mime: 'This MIME content type is not supported by the reader.',
  missing_body: 'Some body data is missing or unavailable in this response.',
}
export function ReaderBody({
  state,
  onRetry,
  diagnosticsEnabled = false,
  structure = null,
  onToggleDiagnostics,
}: {
  state: ReaderState
  onRetry?: () => void
  diagnosticsEnabled?: boolean
  structure?: ReaderStructure | null
  onToggleDiagnostics?: (enabled: boolean) => void
}) {
  const panel = onToggleDiagnostics && (
    <ReaderStructuralPanel
      enabled={diagnosticsEnabled}
      structure={structure}
      onToggle={onToggleDiagnostics}
    />
  )
  if (state.status === 'idle' || state.status === 'loading')
    return (
      <>
        <p role="status">
          Loading message content… Close the reader to cancel.
        </p>
        {panel}
      </>
    )
  if (state.status === 'error')
    return (
      <>
        <div role="alert">
          <p>{state.message}</p>
          <button className="button" onClick={onRetry}>
            Retry message
          </button>
        </div>
        {panel}
      </>
    )
  return (
    <>
      <ReadyBody content={state.content} />
      {panel}
    </>
  )
}
function watchTheme(update: () => void) {
  const observer = new MutationObserver(update)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'style', 'data-theme'],
  })
  const media = window.matchMedia?.('(prefers-color-scheme: dark)')
  media?.addEventListener('change', update)
  return () => {
    observer.disconnect()
    media?.removeEventListener('change', update)
  }
}

function appScheme() {
  const scheme = getComputedStyle(document.documentElement).colorScheme
  if (scheme.includes('light') && scheme.includes('dark'))
    return window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light'
  return scheme.includes('light') ? 'light' : 'dark'
}

function EmailFrame({ source }: { source: string }) {
  const scheme = useSyncExternalStore(watchTheme, appScheme)
  return (
    <iframe
      className="reader-formatted"
      title="Formatted email content"
      sandbox="allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      srcDoc={source.replace('<html>', `<html data-theme="${scheme}">`)}
    />
  )
}

function ReadyBody({ content }: { content: MessageContent }) {
  const presentation = content.presentation
  const [mode, setMode] = useState<'formatted' | 'readable' | 'original'>(
    presentation?.formatted && presentation.formattedDefault !== false
      ? 'formatted'
      : 'readable',
  )
  const [loadImages, setLoadImages] = useState(false)
  const text =
    mode === 'original' && presentation
      ? presentation.originalText
      : content.text
  return (
    <>
      {Object.entries(content.recipients)
        .filter(([, value]) => value)
        .map(([name, value]) => (
          <p className="reader-recipient" key={name}>
            <strong>
              {name === 'to' ? 'To' : name === 'cc' ? 'Cc' : 'Bcc'}:
            </strong>{' '}
            {value}
          </p>
        ))}
      {content.status === 'partial' && (
        <p role="status">
          Partial readable content. Some message parts are unavailable below.
        </p>
      )}
      {content.status === 'empty' && (
        <p>
          {presentation?.formatted
            ? 'No text was extracted. The formatted message may contain images.'
            : 'This message has no readable text.'}
        </p>
      )}
      {content.notices.map((notice) => (
        <p className="quiet-note" key={notice}>
          {descriptions[notice]}
        </p>
      ))}
      {presentation && (
        <div className="reader-tools">
          <select
            aria-label="Message text view"
            value={mode}
            onChange={(event) => {
              if (
                event.target.value === 'formatted' ||
                event.target.value === 'readable' ||
                event.target.value === 'original'
              )
                setMode(event.target.value)
            }}
          >
            {presentation.formatted && (
              <option value="formatted">Formatted</option>
            )}
            <option value="readable">Readable</option>
            <option value="original">Original text</option>
          </select>
          {mode === 'formatted' &&
            presentation.formatted &&
            presentation.formatted.remoteImages > 0 &&
            !loadImages && (
              <button
                type="button"
                className="reader-images"
                onClick={() => setLoadImages(true)}
              >
                <ImageIcon size={16} aria-hidden="true" /> Load remote images
              </button>
            )}
        </div>
      )}
      {mode === 'readable' && presentation?.reason === 'contaminated_plain' && (
        <p className="quiet-note">
          Readable uses the HTML alternative because the plain-text part
          contains formatting residue. Original text remains available.
        </p>
      )}
      {mode === 'readable' &&
        presentation?.reason === 'presentation_artifacts' && (
          <p className="quiet-note">
            Readable uses the matching HTML alternative because the plain-text
            part has strong presentation residue. Original text remains
            available.
          </p>
        )}
      {mode === 'readable' && presentation?.reason === 'plain_cleaned' && (
        <p className="quiet-note">
          Readable suppresses strongly identified presentation residue. Original
          text preserves every decoded character and URL.
        </p>
      )}
      {mode === 'readable' &&
        presentation?.reason === 'plain_html_unavailable' && (
          <p className="quiet-note">
            The HTML alternative could not be read safely. Showing the original
            plain text.
          </p>
        )}
      {mode === 'readable' &&
        presentation?.reason === 'plain_html_incomplete' && (
          <p className="quiet-note">
            The HTML alternative may omit a price, date, condition or other
            important text. Readable keeps the safer plain-text version; inspect
            Original text for its exact decoded source.
          </p>
        )}
      {mode === 'original' && presentation && (
        <p className="quiet-note">
          Decoded original{' '}
          {presentation.originalFormat === 'html'
            ? 'HTML source'
            : presentation.originalFormat === 'mixed'
              ? 'MIME body sections'
              : 'plain-text MIME part'}
          , shown as inert text. No cleanup is applied.
        </p>
      )}
      {mode === 'formatted' && presentation?.formatted && (
        <section aria-label="Formatted email view">
          {presentation.formattedDefault === false && (
            <p role="status">
              This HTML alternative may omit information present in the plain
              text. Compare Readable or Original before relying on it.
            </p>
          )}
          {presentation.formatted.remoteImages > 0 && (
            <p className="reader-privacy" role="status">
              {loadImages
                ? 'Images enabled for this message.'
                : 'Loading images may tell the sender you opened this email.'}
            </p>
          )}
          {presentation.formatted.unavailableImages > 0 && (
            <p className="quiet-note">
              Some embedded or unsupported images cannot be shown without
              attachment retrieval.
            </p>
          )}
          <EmailFrame
            source={
              loadImages
                ? presentation.formatted.imageDocument
                : presentation.formatted.blockedDocument
            }
          />
        </section>
      )}
      {mode !== 'formatted' && text && (
        <div className="reader-text">{text}</div>
      )}
      {mode === 'original' && !text && <p>The original text part is empty.</p>}
      {mode === 'readable' && presentation && presentation.links.length > 0 && (
        <details aria-label="Link destinations">
          <summary>
            Inspect link destinations ({presentation.links.length})
          </summary>
          <p>
            Inspection shows text only. No destination opens or loads
            automatically.
          </p>
          <ol>
            {presentation.links.map((link, index) => (
              <li key={index}>
                <details>
                  <summary>{link.label}</summary>
                  <p>
                    {link.destination ??
                      'Destination unavailable or blocked. Only absolute HTTP/HTTPS URLs without credentials are supported.'}
                  </p>
                </details>
              </li>
            ))}
          </ol>
        </details>
      )}
      {mode === 'readable' &&
        presentation?.readableSource === 'plain' &&
        presentation.links.length === 0 &&
        /https?:\/\//i.test(presentation.originalText) && (
          <p className="quiet-note">
            This plain-text view has no inspected link destinations. URLs remain
            inert text; switch to Original text to inspect the decoded source.
          </p>
        )}

      {content.attachments.length > 0 && (
        <section aria-label="Attachments">
          <h3>Attachments · metadata only</h3>
          <ul>
            {content.attachments.map((attachment, index) => (
              <li key={index}>
                {attachment.filename} · {attachment.mimeType}
                {attachment.size !== null ? ` · ${attachment.size} bytes` : ''}
              </li>
            ))}
          </ul>
          <p>No attachment download or preview is available.</p>
        </section>
      )}
    </>
  )
}
export function ReaderDiagnostics({ metrics }: { metrics: ReaderMetrics }) {
  if (!metrics.requestAttempts) return null
  return (
    <details className="reader-diagnostics">
      <summary>Message-reader diagnostics</summary>
      <p>
        Current authorization session · client-observed, excludes consent and
        inbox sync.
      </p>
      <dl>
        {Object.entries(metrics).map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              {value === null
                ? 'Not measured'
                : name.endsWith('Ms')
                  ? `${Math.round(value)} ms`
                  : value}
            </dd>
          </div>
        ))}
      </dl>
      <p>
        Aggregate requests and outcomes only. No message identifiers or content.
        Successful parsing can still produce unsupported content.
      </p>
    </details>
  )
}
/** Development-only structural data; never serialize errors, MIME values or message fields. */
export function ReaderStructuralPanel({
  enabled,
  structure,
  onToggle,
}: {
  enabled: boolean
  structure: ReaderStructure | null
  onToggle: (enabled: boolean) => void
}) {
  const [copyStatus, setCopyStatus] = useState('')
  const approvedJson =
    enabled && structure ? serializeReaderStructure(structure) : null
  if (!import.meta.env.DEV) return null
  return (
    <details>
      <summary>Reader structure (development only)</summary>
      <p>Reader implementation: phase3b-diagnostic-v2</p>
      <label>
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => {
            setCopyStatus('')
            onToggle(event.target.checked)
          }}
        />{' '}
        Enable structural diagnostics and reload this message
      </label>
      <p>
        Off by default. Memory only. Enabling reloads this message. Share only
        the fields shown here; never share Original text, URLs, headers, IDs or
        browser logs. Closing clears the app record; text already copied to your
        device clipboard remains there until you replace it.
      </p>
      {enabled && !structure && (
        <p role="status">Collecting structural fields for this message…</p>
      )}
      {enabled && structure && approvedJson && (
        <>
          <p role="status">Structural fields ready for inspection.</p>
          <dl>
            {Object.entries(structure).map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <label>
            Approved structural JSON for manual copy
            <textarea
              aria-label="Approved structural JSON for manual copy"
              readOnly
              rows={16}
              value={approvedJson}
              onFocus={(event) => event.currentTarget.select()}
            />
          </label>
          <button
            type="button"
            className="button"
            onClick={() => {
              const blocked =
                'Clipboard blocked. Select and copy the approved JSON above manually.'
              if (!navigator.clipboard?.writeText) {
                setCopyStatus(
                  'Clipboard unavailable. Select and copy the approved JSON above manually.',
                )
                return
              }
              try {
                void navigator.clipboard.writeText(approvedJson).then(
                  () => setCopyStatus('Structural fields copied.'),
                  () => setCopyStatus(blocked),
                )
              } catch {
                setCopyStatus(blocked)
              }
            }}
          >
            Copy structural fields
          </button>
          <p role="status">{copyStatus}</p>
        </>
      )}
    </details>
  )
}

import { useEffect, useRef, useState } from 'react'
import {
  formatRecipient,
  reviewDraft,
  type Draft,
  type Recipient,
  type Review,
} from './draft'
import type { SendingState } from '../../hooks/useSending'
import type { SendTransport } from './sendAttempt'
import { SendAttempt, SimulatedTransport, type SendResult } from './sendAttempt'

const simulatedOutcomes: Record<SendResult, string> = {
  confirmed: 'Simulated: accepted. Nothing was sent.',
  rejected:
    'Simulated: refused. Nothing was sent. Edit the draft or try again.',
  unauthorized: 'Simulated: not allowed. Nothing was sent.',
  limited: 'Simulated: too many messages. Nothing was sent.',
  unknown:
    'Simulated: the answer was lost, so the message may have gone out. With a real account, check your sent mail before trying again.',
}
const outcomes: Record<SendResult, string> = {
  confirmed: 'Sent. Gmail accepted the message.',
  rejected: 'Gmail refused this message. Nothing was sent.',
  unauthorized: 'Permission to send has ended. Nothing was sent.',
  limited: 'Gmail’s sending limit was reached. Nothing was sent. Try later.',
  unknown:
    'The answer was lost, so this message may have been sent. Check your sent mail in Gmail before you send it again.',
}
const permission: Record<SendingState, string> = {
  loading: 'Preparing Google permission…',
  needed:
    'Sending needs a separate Google permission. It lasts for this page session.',
  waiting: 'Waiting for Google…',
  checking: 'Checking the account…',
  allowed: '',
  mismatch:
    'You chose a different Google account. Choose the connected one to send.',
  error: 'Permission to send was not granted. Reading mail still works.',
}
export interface GmailSending {
  state: SendingState
  allow: () => void
  transport: () => SendTransport
  /** The session ended while Gmail’s answer was still due. */
  onInterrupted: () => void
}
export const emptyDraft: Draft = {
  to: '',
  cc: '',
  bcc: '',
  subject: '',
  body: '',
}

/**
 * Drafts live in this component and end when it closes. Without `gmail`, this
 * is the demo and nothing can be sent.
 */
export function ComposeDialog({
  title,
  initial,
  from,
  gmail,
  onClose,
}: {
  title: string
  initial: Draft
  from: Recipient
  gmail?: GmailSending
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [draft, setDraft] = useState(initial)
  const [problems, setProblems] = useState<string[]>([])
  const [review, setReview] = useState<Review | null>(null)
  const [simulated, setSimulated] = useState<SendResult>('confirmed')
  const attempt = useRef<SendAttempt | null>(null)
  const [state, setState] = useState<SendAttempt['state']>('ready')
  const changed = (Object.keys(initial) as (keyof Draft)[]).some(
    (key) => draft[key] !== initial[key],
  )
  // Survives editing, because the earlier message may still have gone out.
  const [unsure, setUnsure] = useState(false)
  const unfinished =
    state === 'sending' ||
    state === 'unknown' ||
    (changed && state !== 'confirmed')
  const interrupted = useRef<(() => void) | null>(null)
  useEffect(() => () => interrupted.current?.(), [])
  useEffect(() => {
    const element = dialog.current
    const previous = document.activeElement
    element?.showModal()
    return () => {
      element?.close()
      if (previous instanceof HTMLElement) previous.focus()
    }
  }, [])
  useEffect(() => {
    if (!unfinished) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unfinished])
  useEffect(() => {
    if (review) heading.current?.focus()
  }, [review])
  function close() {
    if (state === 'sending') return false
    if (unfinished && !window.confirm('Discard this draft? It is not saved.'))
      return false
    onClose()
    return true
  }
  function edit() {
    attempt.current = null
    setReview(null)
    setState('ready')
  }
  async function send(checkedSentMail = false) {
    if (!review) return
    attempt.current ??= new SendAttempt(
      review,
      gmail?.transport ?? (() => new SimulatedTransport(simulated)),
    )
    const current = attempt.current
    const result = current.send(checkedSentMail ? { checkedSentMail } : {})
    setState(current.state)
    interrupted.current = gmail?.onInterrupted ?? null
    await result
    interrupted.current = null
    if (current.state === 'unknown') setUnsure(true)
    if (current.state === 'confirmed') setUnsure(false)
    if (attempt.current === current) setState(current.state)
  }
  const settled = state === 'sending' || state === 'confirmed'
  const field = (name: 'to' | 'cc' | 'bcc' | 'subject', label: string) => (
    <label>
      {label}
      <input
        name={name}
        value={draft[name]}
        autoComplete="off"
        onChange={(event) => setDraft({ ...draft, [name]: event.target.value })}
      />
    </label>
  )
  const list = (label: string, items: readonly Recipient[]) =>
    items.length > 0 && (
      <>
        <dt>{label}</dt>
        <dd>{items.map(formatRecipient).join(', ')}</dd>
      </>
    )
  return (
    <dialog
      ref={dialog}
      className="message-dialog compose"
      aria-labelledby="compose-title"
      onClose={() => {
        // The browser can close a dialog despite preventDefault, for example
        // after Escape is pressed twice. Bring an unfinished draft back.
        if (dialog.current && !dialog.current.open && !close())
          dialog.current?.showModal()
      }}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
    >
      <h2 id="compose-title" ref={heading} tabIndex={-1}>
        {review ? 'Review before sending' : title}
      </h2>
      <p className="quiet-note">
        {gmail
          ? 'Your draft is not saved. Nothing is sent until you review it and choose Send.'
          : 'Demo only. This never sends email or saves your draft.'}
      </p>
      {!review ? (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            const result = reviewDraft(draft, from)
            setProblems(result.ok ? [] : result.problems)
            if (result.ok) setReview(result.review)
          }}
        >
          {draft.notice && (
            <p className="compose-warnings" role="note">
              {draft.notice}
            </p>
          )}
          {field('to', 'To')}
          {field('cc', 'Cc')}
          {field('bcc', 'Bcc')}
          {field('subject', 'Subject')}
          <label>
            Message
            <textarea
              name="body"
              rows={10}
              value={draft.body}
              onChange={(event) =>
                setDraft({ ...draft, body: event.target.value })
              }
            />
          </label>
          {problems.length > 0 && (
            <ul role="alert">
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          )}
          <div className="cache-actions">
            <button className="button" type="submit">
              Review
            </button>
            <button className="button" type="button" onClick={() => close()}>
              Close draft
            </button>
          </div>
        </form>
      ) : (
        <>
          <dl>
            {list('From', [review.from])}
            {list('To', review.to)}
            {list('Cc', review.cc)}
            {list('Bcc, hidden from others', review.bcc)}
            <dt>Subject</dt>
            <dd>{review.subject || '(none)'}</dd>
            <dt>Attachments</dt>
            <dd>None</dd>
          </dl>
          <pre className="compose-body">{review.body}</pre>
          {review.warnings.length > 0 && (
            <ul className="compose-warnings">
              {review.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          )}
          {gmail && unsure && state !== 'unknown' && (
            <p className="compose-warnings" role="note">
              An earlier version may have been sent. Check your sent mail first.
            </p>
          )}
          {gmail && gmail.state !== 'allowed' && state !== 'confirmed' && (
            <p role="note">{permission[gmail.state]}</p>
          )}
          {!gmail && state === 'ready' && (
            <label>
              Simulated result
              <select
                value={simulated}
                onChange={(event) => {
                  const { value } = event.target
                  if (
                    value === 'confirmed' ||
                    value === 'rejected' ||
                    value === 'unknown'
                  )
                    setSimulated(value)
                }}
              >
                <option value="confirmed">Accepted</option>
                <option value="rejected">Refused</option>
                <option value="unknown">Answer lost</option>
              </select>
            </label>
          )}
          <p role="status">
            {state === 'sending'
              ? gmail
                ? 'Sending…'
                : 'Simulating…'
              : state === 'ready'
                ? ''
                : (gmail ? outcomes : simulatedOutcomes)[state]}
          </p>
          <div className="cache-actions">
            {gmail && gmail.state !== 'allowed' && !settled && (
              <button
                className="button"
                disabled={['loading', 'waiting', 'checking'].includes(
                  gmail.state,
                )}
                onClick={gmail.allow}
              >
                Allow sending
              </button>
            )}
            {(!gmail || gmail.state === 'allowed') && !settled && (
              <button
                className="button"
                onClick={() => void send(state === 'unknown')}
              >
                {state === 'unknown'
                  ? gmail
                    ? 'I checked, send again'
                    : 'I checked, simulate again'
                  : gmail
                    ? 'Send'
                    : 'Simulate sending'}
              </button>
            )}
            {state !== 'confirmed' && (
              <button
                className="button"
                disabled={state === 'sending'}
                onClick={edit}
              >
                Edit draft
              </button>
            )}
            <button
              className="button"
              disabled={state === 'sending'}
              onClick={() => close()}
            >
              Close draft
            </button>
          </div>
        </>
      )}
    </dialog>
  )
}

import { useEffect, useRef, useState } from 'react'
import {
  formatRecipient,
  reviewDraft,
  type Draft,
  type Recipient,
  type Review,
} from './draft'
import { SendAttempt, SimulatedTransport, type SendResult } from './sendAttempt'

const outcomes: Record<SendResult, string> = {
  confirmed: 'Simulated: accepted. Nothing was sent.',
  rejected:
    'Simulated: refused. Nothing was sent. Edit the draft or try again.',
  unknown:
    'Simulated: the answer was lost, so the message may have gone out. With a real account, check your sent mail before trying again.',
}
export const emptyDraft: Draft = {
  to: '',
  cc: '',
  bcc: '',
  subject: '',
  body: '',
}

/** Demo only. Drafts live in this component and end when it closes. */
export function ComposeDialog({
  title,
  initial,
  from,
  onClose,
}: {
  title: string
  initial: Draft
  from: Recipient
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
  const unfinished = changed && state !== 'confirmed'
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
      new SimulatedTransport(simulated),
    )
    const current = attempt.current
    const result = current.send(checkedSentMail ? { checkedSentMail } : {})
    setState(current.state)
    await result
    if (attempt.current === current) setState(current.state)
  }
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
        Demo only. This never sends email or saves your draft.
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
          {state === 'ready' && (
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
              ? 'Simulating…'
              : state === 'ready'
                ? ''
                : outcomes[state]}
          </p>
          <div className="cache-actions">
            {(state === 'ready' || state === 'rejected') && (
              <button className="button" onClick={() => void send()}>
                Simulate sending
              </button>
            )}
            {state === 'unknown' && (
              <button className="button" onClick={() => void send(true)}>
                I checked, simulate again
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

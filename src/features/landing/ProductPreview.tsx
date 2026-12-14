import { useState } from 'react'
import { ArrowUpRight, Inbox } from 'lucide-react'
import { mockMessages } from '../../data/mock/messages'
import { formatDate } from '../inbox/formatDate'
import { classify } from '../classification/classify'

// Only bundled synthetic fixtures can reach the public page.
const examples = [
  'Build Together',
  'Orbit Careers',
  'North Bank',
  'Field Supply',
].flatMap((name) => {
  const message = mockMessages.find((item) => item.sender.name === name)
  return message ? [{ ...message, classification: classify(message) }] : []
})

export function ProductPreview() {
  const [selected, setSelected] = useState(0)
  const active = examples[selected]
  if (!active) return null
  return (
    <figure className="product-preview" aria-label="Synthetic product preview">
      <figcaption className="preview-window-bar">
        <Inbox size={19} />
        <strong>Inbox</strong>
        <span>{mockMessages.length} synthetic messages</span>
        <span className="preview-source">Synthetic preview</span>
      </figcaption>
      <div className="preview-workspace">
        <div className="preview-list">
          {examples.map(({ id, sender, subject, receivedAt }, index) => (
            <button
              type="button"
              key={id}
              aria-pressed={index === selected}
              onClick={() => setSelected(index)}
              aria-controls="sample-explanation"
            >
              <span className="sender-monogram" aria-hidden="true">
                {sender.name
                  .split(' ')
                  .map((word) => word[0])
                  .join('')}
              </span>
              <span className="preview-line">
                <strong>{sender.name}</strong>
                <span>{subject}</span>
              </span>
              <time dateTime={receivedAt}>{formatDate(receivedAt)}</time>
            </button>
          ))}
        </div>
        <div
          className="preview-content"
          aria-live="polite"
          id="sample-explanation"
        >
          <span className="preview-priority">
            {active.classification.priority} priority
          </span>
          <h2>{active.subject}</h2>
          <p>{active.snippet}</p>
          <div className="preview-reason">
            <strong>{active.classification.category}</strong>
            <p>
              {active.classification.reason.replace(
                /^Matched subject contains/,
                'Subject contains',
              )}
            </p>
          </div>
          <a className="inline-link" href="/app/inbox">
            Explore the inbox <ArrowUpRight size={16} />
          </a>
        </div>
      </div>
    </figure>
  )
}

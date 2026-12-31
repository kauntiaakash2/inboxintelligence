import { useState } from 'react'
import {
  categories,
  priorities,
  type ClassifiedMessage,
} from '../../domain/models'
import type { CorrectionChange } from '../../domain/corrections'

export interface CorrectionProps {
  /** Where a choice goes: storage for this account, or this visit only. */
  saved: boolean
  isLive: boolean
  onChange: (change: CorrectionChange) => void
}
export function CorrectionForm({
  message,
  saved,
  isLive,
  onChange,
}: CorrectionProps & { message: ClassifiedMessage }) {
  const { classification } = message
  const [category, setCategory] = useState(classification.category)
  const [priority, setPriority] = useState(classification.priority)
  const [done, setDone] = useState('')
  // Undo can reveal a sender choice or the rule. Show whichever applies now.
  const [shown, setShown] = useState(classification)
  if (
    shown.category !== classification.category ||
    shown.priority !== classification.priority
  ) {
    setShown(classification)
    setCategory(classification.category)
    setPriority(classification.priority)
  }
  const address = message.sender.address.toLowerCase()
  const { corrected } = classification
  function save(target: 'message' | 'sender') {
    onChange({
      target,
      key: target === 'message' ? message.id : address,
      category,
      priority,
      at: Date.now(),
    })
    setDone(
      target === 'message'
        ? 'Changed for this message.'
        : `Changed for loaded and future mail from ${address}.`,
    )
  }
  return (
    <form
      className="correction-form"
      aria-label="Change category or priority"
      onSubmit={(event) => {
        event.preventDefault()
        save('message')
      }}
    >
      <label>
        Category{' '}
        <select
          name="category"
          value={category}
          onChange={(event) => {
            const next = categories.find((c) => c === event.target.value)
            if (next) setCategory(next)
          }}
        >
          {categories.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <label>
        Priority{' '}
        <select
          name="priority"
          value={priority}
          onChange={(event) => {
            const next = priorities.find((p) => p === event.target.value)
            if (next) setPriority(next)
          }}
        >
          {priorities.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <div className="cache-actions">
        <button className="button" type="submit">
          Change this message
        </button>
        {address && (
          <button
            className="button"
            type="button"
            onClick={() => save('sender')}
          >
            Change all from this sender
          </button>
        )}
        {corrected && (
          <button
            className="button"
            type="button"
            onClick={() => {
              onChange({
                target: corrected.target,
                key: corrected.target === 'message' ? message.id : address,
                remove: true,
              })
              setDone('Undone.')
            }}
          >
            {corrected.target === 'message' ? 'Undo' : 'Undo for this sender'}
          </button>
        )}
      </div>
      <p className="quiet-note" role="status">
        {done}{' '}
        {saved
          ? 'Choices are saved in this browser with your mailbox cache.'
          : 'Choices last until you reload or change account.'}{' '}
        {isLive && 'Gmail is not changed.'}
      </p>
    </form>
  )
}

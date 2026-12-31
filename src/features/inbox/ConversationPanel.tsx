import type { EmailMessage } from '../../domain/models'
import type { ConversationState } from '../../hooks/useConversation'
import { formatDate } from './formatDate'

export interface ConversationProps {
  state: ConversationState
  onLoad: () => void
  onOpen: (message: EmailMessage) => void
}
const plural = (count: number, text: string) =>
  count ? `${count} ${count === 1 ? 'message' : 'messages'} ${text}.` : ''

export function ConversationPanel({
  current,
  state,
  onLoad,
  onOpen,
}: ConversationProps & { current: string }) {
  return (
    <section className="conversation" aria-label="Conversation">
      {state.status !== 'ready' ? (
        <>
          <button
            className="button"
            disabled={state.status === 'loading'}
            onClick={onLoad}
          >
            {state.status === 'loading'
              ? 'Loading conversation…'
              : state.status === 'error'
                ? 'Try conversation again'
                : 'Show conversation'}
          </button>
          {state.status === 'error' && <p role="alert">{state.message}</p>}
        </>
      ) : (
        <>
          <h3>
            Conversation · {state.conversation.messages.length}{' '}
            {state.conversation.messages.length === 1 ? 'message' : 'messages'},
            oldest first
          </h3>
          <ol>
            {state.conversation.messages.map((message) => (
              <li key={message.id}>
                <button
                  className="text-button"
                  aria-current={message.id === current ? 'true' : undefined}
                  onClick={() => onOpen(message)}
                >
                  {message.sender.name} · {formatDate(message.receivedAt)}
                  {message.id === current && ' · open'}
                </button>
              </li>
            ))}
          </ol>
          <p className="quiet-note">
            {[
              plural(state.conversation.older, 'older than these not shown'),
              plural(state.conversation.excluded, 'in Spam or Trash not shown'),
              plural(state.conversation.unreadable, 'could not be read'),
              'Opening one requests its content from Gmail.',
            ]
              .filter(Boolean)
              .join(' ')}
          </p>
        </>
      )}
    </section>
  )
}

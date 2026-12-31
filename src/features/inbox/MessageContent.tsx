import type { ReaderState } from '../../domain/messageContent'
import { ReaderBody } from '../reader/ReaderBody'
import type { ReaderStructure } from '../reader/readerStructure'
import { ArrowDown, Sparkles, X, Mail } from 'lucide-react'
import type { ClassifiedMessage } from '../../domain/models'
import { formatDate } from './formatDate'
import { CorrectionForm, type CorrectionProps } from './CorrectionForm'
import { ConversationPanel, type ConversationProps } from './ConversationPanel'
import type { describeSender } from '../patterns/senderPatterns'
export type ComposeKind = 'reply' | 'reply-all' | 'forward'
export interface MessageContentProps {
  message: ClassifiedMessage
  onClose: () => void
  isLive?: boolean
  reader?: ReaderState
  onRetry?: () => void
  diagnosticsEnabled?: boolean
  structure?: ReaderStructure | null
  onToggleDiagnostics?: (enabled: boolean) => void
  sender?: ReturnType<typeof describeSender>
  correction?: CorrectionProps
  conversation?: ConversationProps
  onCompose?: (kind: ComposeKind) => void
  /** Everyone the message was addressed to. */
  others?: string
}
export function MessageContent({
  message,
  onClose,
  isLive = false,
  reader = { status: 'loading' },
  onRetry,
  diagnosticsEnabled = false,
  structure = null,
  onToggleDiagnostics,
  sender,
  correction,
  conversation,
  onCompose,
  others = '',
}: MessageContentProps) {
  return (
    <>
      <div className="detail-top">
        <span className="reader-source">
          <Mail size={16} aria-hidden="true" />
          {isLive ? 'Gmail · read-only reader' : 'Synthetic message'}
        </span>
        <button
          className="icon-button"
          onClick={onClose}
          aria-label="Close message"
        >
          <X size={20} />
        </button>
      </div>
      <h2 id="detail-title" tabIndex={-1}>
        {message.subject}
      </h2>
      <div className="detail-sender">
        <div>
          <strong>{message.sender.name}</strong>
          <span>{message.sender.address}</span>
        </div>
        <span>
          {formatDate(message.receivedAt)} ·{' '}
          {message.unread ? 'Unread' : 'Read'}
        </span>
      </div>
      <div className={isLive ? 'detail-body live-body' : 'detail-body'}>
        {isLive ? (
          <ReaderBody
            key={message.id}
            state={reader}
            onRetry={onRetry}
            diagnosticsEnabled={diagnosticsEnabled}
            structure={structure}
            onToggleDiagnostics={onToggleDiagnostics}
          />
        ) : (
          (message.body ?? message.snippet)
        )}
      </div>
      {onCompose && (
        <div className="cache-actions">
          <button className="button" onClick={() => onCompose('reply')}>
            Reply
          </button>
          {/@[^]*@/.test(others) && (
            <button className="button" onClick={() => onCompose('reply-all')}>
              Reply all
            </button>
          )}
          <button className="button" onClick={() => onCompose('forward')}>
            Forward
          </button>
        </div>
      )}
      {conversation && (
        <ConversationPanel current={message.id} {...conversation} />
      )}
      <section className="classification-box">
        <h3>
          <Sparkles size={17} /> Why this category?
        </h3>
        <div className="message-tags">
          <span className="tag">{message.classification.category}</span>
          <span
            className={`priority priority-${message.classification.priority.toLowerCase()}`}
          >
            {message.classification.priority} priority
          </span>
        </div>
        {message.classification.corrected && (
          <p>
            {message.classification.corrected.target === 'message'
              ? 'You chose this for the message.'
              : 'You chose this for the sender.'}{' '}
            The rule said {message.classification.corrected.from},{' '}
            {message.classification.corrected.fromPriority} priority.
          </p>
        )}
        <p>{message.classification.reason}</p>
        {sender && (
          <p>
            {sender.count === 1
              ? 'The only loaded message from this address.'
              : `${sender.count} loaded messages from this address, ${Math.round(sender.share * 100)}% in ${sender.usual}.`}
            {sender.novelty === 'new-sender' &&
              sender.count > 1 &&
              ' This was the first.'}
            {sender.novelty === 'new-subject' &&
              ' This subject is unlike the earlier ones. Sender addresses can be forged, so check before you act.'}
          </p>
        )}
        <dl>
          <dt>Evidence confidence</dt>
          <dd>
            {Math.round(message.classification.confidence * 100)}% · heuristic,
            not probability
          </dd>
          <dt>Rule</dt>
          <dd>{message.classification.ruleId ?? 'Unknown-message fallback'}</dd>
          <dt>Priority score</dt>
          <dd>
            {message.classification.priorityScore}/100 ·{' '}
            {message.classification.corrected
              ? 'your choice'
              : 'fixed rule weight'}
          </dd>
        </dl>
        <p className="quiet-note">
          Fixed rules can misclassify messages. Your changes do not alter the
          rules.
        </p>
        {correction && (
          <CorrectionForm key={message.id} message={message} {...correction} />
        )}
      </section>
      <div className="detail-labels">
        <ArrowDown size={15} />{' '}
        {isLive ? 'Gmail labels:' : 'Gmail-style mock labels:'}{' '}
        {message.labels.join(', ')}
      </div>
    </>
  )
}

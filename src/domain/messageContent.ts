/** Reader-only content. Never attach this to indexed messages or telemetry. */
export type ReaderNotice =
  'out_of_line' | 'attachments_only' | 'unsupported_mime' | 'missing_body'
export interface AttachmentMetadata {
  filename: string
  mimeType: string
  size: number | null
}
export interface ReadableLink {
  label: string
  destination: string | null
}
export interface FormattedEmail {
  blockedDocument: string
  imageDocument: string
  remoteImages: number
  unavailableImages: number
}
export interface ReaderPresentation {
  /** Sanitized, isolated HTML documents; active message memory only. */
  formatted?: FormattedEmail
  /** False when the HTML alternative may omit facts present in plain text. */
  formattedDefault?: boolean
  originalText: string
  originalFormat: 'plain' | 'html' | 'mixed'
  readableSource: 'plain' | 'html' | 'mixed'
  reason:
    | 'plain_preferred'
    | 'html_fallback'
    | 'contaminated_plain'
    | 'plain_html_unavailable'
    | 'plain_html_incomplete'
    | 'mixed'
    | 'presentation_artifacts'
    | 'plain_cleaned'
  links: ReadableLink[]
}
export interface MessageContent {
  status: 'text' | 'partial' | 'unsupported' | 'empty'
  text: string
  presentation?: ReaderPresentation
  recipients: { to: string; cc: string; bcc: string }
  attachments: AttachmentMetadata[]
  notices: ReaderNotice[]
  /** For replies. Memory only, and unchecked text from the message. */
  reply?: { threadId: string; messageId: string; replyTo: string }
}
export interface MessageContentRepository {
  getContent(id: string, signal: AbortSignal): Promise<MessageContent>
}
export type ReaderState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; content: MessageContent }
  | { status: 'error'; message: string }

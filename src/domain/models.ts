export const categories = [
  'Personal',
  'Jobs and internships',
  'Education',
  'Finance',
  'Security',
  'Orders',
  'Promotions',
  'Newsletters',
  'Events and deadlines',
  'Spam review',
  'Uncategorized',
] as const
export type EmailCategory = (typeof categories)[number]
export const priorities = ['High', 'Medium', 'Low'] as const
export type Priority = (typeof priorities)[number]
export interface EmailSender {
  id: string
  name: string
  /** Empty when the provider sender address is unavailable or cannot be parsed. */
  address: string
}
export interface EmailMessage {
  id: string
  sender: EmailSender
  subject: string
  snippet: string
  receivedAt: string
  labels: string[]
  unread: boolean
  body?: string
  /** Demo mail only. Gmail recipients stay in the reader. */
  to?: string
  cc?: string
}
export interface ClassificationResult {
  category: EmailCategory
  confidence: number
  reason: string
  ruleId?: string
  priority: Priority
  priorityScore: number
  novel: boolean
  /** Set when the person changed the rule's answer. */
  corrected?: {
    target: 'message' | 'sender'
    from: EmailCategory
    fromPriority: Priority
  }
}
export interface ClassifiedMessage extends EmailMessage {
  classification: ClassificationResult
}
export interface ClassificationRule {
  id: string
  category: EmailCategory
  keywords: readonly string[]
  senderDomain?: string
  label?: string
  priority: Priority
}
export const metricNames = [
  'message_indexed',
  'classification_completed',
  'category_corrected',
  'sync_started',
  'sync_completed',
  'sync_failed',
  'full_body_retrieval_requested',
  'metadata_only_classification',
] as const
export type MetricName = (typeof metricNames)[number]
export interface MetricEvent {
  name: MetricName
  timestamp: number
  source: 'synthetic' | 'real'
  jobId: string
  durationMs?: number
}
export interface EmailRepository {
  list(): Promise<EmailMessage[]>
}
export interface Instrumentation {
  track(event: MetricEvent): void
  snapshot(): readonly MetricEvent[]
}

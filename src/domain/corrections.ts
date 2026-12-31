import type {
  ClassificationResult,
  ClassifiedMessage,
  EmailCategory,
  Priority,
} from './models'

/** A choice made in this app. It never changes a Gmail label. */
export type Correction = {
  target: 'message' | 'sender'
  /** A message ID, or a sender's exact lowercase address. */
  key: string
  category: EmailCategory
  priority: Priority
  at: number
}
export type CorrectionChange =
  Correction | (Pick<Correction, 'target' | 'key'> & { remove: true })
export const maxCorrections = 1000
export const priorityScores: Record<Priority, number> = {
  High: 90,
  Medium: 55,
  Low: 20,
}

/** Keeps one correction per message or sender. The newest choice wins. */
export function changeCorrections(
  list: readonly Correction[],
  change: CorrectionChange,
): Correction[] {
  const rest = list.filter(
    (item) => item.target !== change.target || item.key !== change.key,
  )
  return 'remove' in change ? rest : [...rest, change]
}

/** Returns untouched messages as they were, so undo restores the rule result. */
export function applyCorrections(
  messages: readonly ClassifiedMessage[],
  list: readonly Correction[],
): ClassifiedMessage[] {
  if (!list.length) return [...messages]
  const byKey = new Map(
    list.map((item) => [item.target + ' ' + item.key, item]),
  )
  return messages.map((message) => {
    const address = message.sender.address.toLowerCase()
    const found =
      byKey.get('message ' + message.id) ??
      (address ? byKey.get('sender ' + address) : undefined)
    if (!found) return message
    const rule = message.classification
    const classification: ClassificationResult = {
      ...rule,
      category: found.category,
      priority: found.priority,
      priorityScore: priorityScores[found.priority],
      novel: false,
      corrected: {
        target: found.target,
        from: rule.category,
        fromPriority: rule.priority,
      },
    }
    return { ...message, classification }
  })
}

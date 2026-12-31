import {
  categories,
  type ClassifiedMessage,
  type EmailCategory,
} from '../../domain/models'

export type Novelty = 'new-sender' | 'new-subject'
export type SenderProfile = {
  count: number
  firstAt: string
  lastAt: string
  usual: EmailCategory
  /** Part of this sender's loaded messages in the usual category. */
  share: number
  novel: ReadonlyMap<string, Novelty>
}
/** Below this, a sender has too little history to call a subject unusual. */
const familiar = 5

/** Drops reply prefixes and numbers, so "Order #12" and "Order #9" match. */
export function subjectTemplate(subject: string): string {
  return subject
    .slice(0, 300)
    .toLocaleLowerCase('en-US')
    .replace(/^(?:\s*(?:re|fwd?|aw|wg)\s*:)+/u, '')
    .replace(/[\p{N}\p{P}\p{S}]+/gu, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 6)
    .join(' ')
}

/**
 * Built from loaded mail each time and never stored. The address identifies a
 * sender here, but an address can be forged, so none of this proves identity.
 */
export function profileSenders(
  messages: readonly ClassifiedMessage[],
): ReadonlyMap<string, SenderProfile> {
  const groups = new Map<string, ClassifiedMessage[]>()
  for (const message of messages) {
    const group = groups.get(message.sender.id)
    if (group) group.push(message)
    else groups.set(message.sender.id, [message])
  }
  return new Map(
    [...groups].map(([sender, group]) => {
      group.sort(
        (a, b) =>
          a.receivedAt.localeCompare(b.receivedAt) || a.id.localeCompare(b.id),
      )
      const counts = new Map<EmailCategory, number>()
      const seen = new Set<string>()
      const words = new Set<string>()
      const novel = new Map<string, Novelty>()
      group.forEach((message, index) => {
        const { category } = message.classification
        counts.set(category, (counts.get(category) ?? 0) + 1)
        const template = subjectTemplate(message.subject)
        const parts = template.split(' ')
        if (index === 0) novel.set(message.id, 'new-sender')
        else if (
          index >= familiar &&
          !seen.has(template) &&
          // Senders that always vary their subjects are not surprising.
          seen.size <= index / 2 &&
          !parts.some((word) => word.length > 3 && words.has(word))
        )
          novel.set(message.id, 'new-subject')
        seen.add(template)
        for (const word of parts) words.add(word)
      })
      const [usual, most] = [...counts].sort(
        (a, b) =>
          b[1] - a[1] || categories.indexOf(a[0]) - categories.indexOf(b[0]),
      )[0]!
      return [
        sender,
        {
          count: group.length,
          firstAt: group[0]!.receivedAt,
          lastAt: group.at(-1)!.receivedAt,
          usual,
          share: most / group.length,
          novel,
        },
      ]
    }),
  )
}

export function describeSender(
  message: ClassifiedMessage,
  profiles: ReadonlyMap<string, SenderProfile>,
) {
  const profile = profiles.get(message.sender.id)
  return {
    count: profile?.count ?? 1,
    usual: profile?.usual ?? message.classification.category,
    share: profile?.share ?? 1,
    novelty: profile?.novel.get(message.id) ?? null,
  }
}

export type Decision = { read: boolean; reason: string }
/**
 * Shadow policy: records what an adaptive reader would do. Nothing acts on it.
 * Every message stays indexed and visible whatever the decision says.
 */
export function retrievalPlan(
  messages: readonly ClassifiedMessage[],
  profiles: ReadonlyMap<string, SenderProfile>,
) {
  const decisions = new Map<string, Decision>()
  for (const message of messages) {
    const { novelty } = describeSender(message, profiles)
    const rule = message.classification
    decisions.set(
      message.id,
      novelty === 'new-sender'
        ? { read: true, reason: 'First loaded message from this sender.' }
        : novelty === 'new-subject'
          ? { read: true, reason: 'Unusual subject for this sender.' }
          : rule.novel
            ? { read: true, reason: 'No rule matched the details.' }
            : {
                read: false,
                reason: 'A familiar sender and a matching rule were enough.',
              },
    )
  }
  const wouldRead = [...decisions.values()].filter((d) => d.read).length
  return {
    version: 'shadow-1' as const,
    decisions,
    wouldRead,
    metadataOnly: decisions.size - wouldRead,
  }
}

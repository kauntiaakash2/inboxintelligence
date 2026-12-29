import type { ClassifiedMessage } from '../../domain/models'
/** One copy per ID, newest first. Live data replaces its older saved copy. */
export function mergeMessages(
  live: readonly ClassifiedMessage[],
  saved: readonly ClassifiedMessage[],
): ClassifiedMessage[] {
  const byId = new Map(
    [...saved, ...live].map((message) => [message.id, message]),
  )
  return [...byId.values()].sort(
    (a, b) =>
      b.receivedAt.localeCompare(a.receivedAt) || a.id.localeCompare(b.id),
  )
}

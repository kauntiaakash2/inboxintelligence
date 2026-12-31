import type { ClassifiedMessage } from '../../domain/models'
/**
 * One copy per ID, newest first. Live data replaces its older saved copy,
 * except for messages a later refresh already updated or removed.
 */
export function mergeMessages(
  live: readonly ClassifiedMessage[],
  saved: readonly ClassifiedMessage[],
  refreshed: ReadonlySet<string> = new Set(),
): ClassifiedMessage[] {
  const byId = new Map(
    [...saved, ...live.filter((message) => !refreshed.has(message.id))].map(
      (message) => [message.id, message],
    ),
  )
  return [...byId.values()].sort(
    (a, b) =>
      b.receivedAt.localeCompare(a.receivedAt) || a.id.localeCompare(b.id),
  )
}

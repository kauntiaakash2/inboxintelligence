import type { RefreshResult } from '../repositories/refreshHistory'
import type { Restored } from './restoreInbox'

export const when = (value: number) =>
  new Date(value).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })

/** Null until an import has finished, because it is still changing the rows. */
export function describeRefresh(
  coverage: NonNullable<Restored['coverage']>,
): { recheck: boolean; text: string } | null {
  if (!coverage.state.startsWith('completed')) return null
  const { history } = coverage
  if (history?.state !== 'ready')
    return {
      recheck: true,
      text: history?.since
        ? 'A full recheck has not finished. Saved mail was kept. Run it again to continue.'
        : 'Gmail can no longer list every change since the last check. Saved mail was kept but may be out of date. A full recheck reads the details of each saved message again.',
    }
  return {
    recheck: false,
    text: history.checkedAt
      ? `Last checked for changes ${when(history.checkedAt)}.`
      : 'Not checked for changes since the import.',
  }
}

export function refreshNotice(result: RefreshResult): string {
  const { added, updated, removed } = result
  const counts =
    added || updated || removed
      ? `${added} added, ${updated} updated, ${removed} removed.`
      : ''
  if (result.state === 'done')
    return `Checked Gmail. ${counts || 'No changes to saved mail.'}`
  if (result.state === 'recheck')
    return 'Changes could not be listed. Run a full recheck to compare every saved message.'
  const why = {
    rate: `Gmail asked the app to wait${result.retryAfterMs ? ` until ${when(result.retryAfterMs)}` : ''}.`,
    quota: "Gmail's request quota was reached. Try again later.",
    permission:
      'Gmail refused access. Check the permission you granted, then try again.',
    network: 'The connection to Gmail failed. Try again.',
    response: 'Gmail returned an answer the app could not use. Try again.',
    budget: 'The check reached its request limit. Run it again to continue.',
  }[result.reason ?? 'network']
  return ['Check stopped.', why, counts].filter(Boolean).join(' ')
}

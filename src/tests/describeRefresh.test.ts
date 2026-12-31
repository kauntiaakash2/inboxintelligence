import { expect, it } from 'vitest'
import { describeRefresh, refreshNotice } from '../services/describeRefresh'
import { mergeMessages } from '../features/inbox/mergeMessages'
import { cacheSummary, cachedRow } from './cacheFixtures'
import { hydrateMetadata } from '../repositories/gmailMetadata'
import { classify } from '../features/classification/classify'

const history = {
  id: '5',
  state: 'ready' as const,
  since: null,
  checkedAt: null,
  retryAfterMs: null,
}
it('offers a check only after an import finished', () => {
  expect(describeRefresh(cacheSummary(3, { state: 'paused', history }))).toBe(
    null,
  )
  expect(describeRefresh(cacheSummary(3, { history }))).toMatchObject({
    recheck: false,
  })
})
it.each([[null], [{ ...history, id: null, state: 'recheck' as const }]])(
  'asks before a full recheck %#',
  (value) => {
    const view = describeRefresh(cacheSummary(3, { history: value }))
    expect(view).toMatchObject({ recheck: true })
    expect(view?.text).toContain('Saved mail was kept')
  },
)
it('explains each outcome in plain words', () => {
  const base = {
    state: 'done' as const,
    reason: null,
    retryAfterMs: null,
    added: 0,
    updated: 0,
    removed: 0,
    touched: [],
  }
  expect(refreshNotice(base)).toBe('Checked Gmail. No changes to saved mail.')
  expect(refreshNotice({ ...base, added: 2, removed: 1 })).toBe(
    'Checked Gmail. 2 added, 0 updated, 1 removed.',
  )
  expect(
    refreshNotice({ ...base, state: 'stopped', reason: 'permission' }),
  ).toContain('permission')
  expect(refreshNotice({ ...base, state: 'recheck' })).toContain('full recheck')
})
it('prefers a refreshed saved copy and hides deleted live mail', () => {
  const message = (n: number, subject: string) => {
    const row = hydrateMetadata(cachedRow(n, { subject }))
    return { ...row, classification: classify(row) }
  }
  const live = [message(0, 'old'), message(1, 'deleted'), message(2, 'live')]
  const saved = [message(0, 'new'), message(2, 'saved')]
  const touched = new Set([message(0, '').id, message(1, '').id])
  expect(mergeMessages(live, saved, touched).map((m) => m.subject)).toEqual([
    'new',
    'live',
  ])
})

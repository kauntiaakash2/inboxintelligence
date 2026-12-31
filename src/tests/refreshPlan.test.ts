import { expect, it } from 'vitest'
import { plan, type Known } from '../repositories/mailCache/refresh'
import type { Account } from '../repositories/mailCache/contracts'

const history = {
  id: '5',
  state: 'ready' as const,
  since: null,
  checkedAt: null,
  retryAfterMs: null,
}
it('stays within the limit when no saved row has a readable date', () => {
  const account = {
    key: 'k',
    enabledAt: 0,
    expiresAt: 100,
    job: { limit: 3, stop: 'exhausted', reservations: 3, selectedCount: 3 },
  } as unknown as Account
  const saved = new Map<string, Known>(
    ['a', 'b', 'c'].map((id) => [id, { internalMs: null, fetchedAt: null }]),
  )
  const result = plan(account, saved, {
    changes: [{ id: 'd', failure: 'malformed' }],
    history,
  })
  expect(result.rows.size).toBe(3)
  expect(account.job.selectedCount).toBe(3)
})

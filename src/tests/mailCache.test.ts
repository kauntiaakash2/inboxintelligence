import { describe, it, expect } from 'vitest'
import {
  account,
  entry,
  root,
  summary,
  windowMs,
  type Account,
  type Entry,
  type Metadata,
} from '../repositories/mailCache/contracts'
import {
  initial,
  register,
  settle,
  advance,
} from '../repositories/mailCache/job'
const key = 'a'.repeat(64)
function fresh(): Account {
  return {
    key,
    generation: crypto.randomUUID(),
    enabledAt: 10,
    consentAt: 10,
    expiresAt: 10 + windowMs,
    job: initial(100, 10),
  }
}
const pending: Entry = {
  partition: key,
  id: 'first',
  state: 'pending',
  attempts: 1,
}
const meta: Metadata = {
  subject: '₹१२३',
  senderName: 'Synthetic',
  senderAddress: '',
  labels: ['UNREAD'],
  internalMs: 1,
  fetchedAt: 11,
}
const indexed = { partition: key, id: 'first', state: 'indexed', ...meta }
describe('strict mail storage records', () => {
  it('accepts the two controls and three row shapes', () => {
    const a = fresh()
    root({ key: 'root', epoch: a.generation })
    account(a, key)
    for (const row of [
      pending,
      indexed,
      { ...pending, state: 'failed', failure: 'missing' },
    ])
      entry(row, a)
    expect(
      settle(a, pending, { id: 'first', attempt: 1, metadata: meta }),
    ).toEqual(indexed)
  })
  it.each([
    'body',
    'snippet',
    'html',
    'access_token',
    'refresh_token',
    'attachments',
    'headers',
    'raw',
    'diagnostics',
    '__proto__',
  ])('rejects extra %s', (field) => {
    const a = fresh()
    const extra = { [field]: 'synthetic' }
    expect(() => entry({ ...indexed, ...extra }, a)).toThrow()
    expect(() =>
      settle(a, pending, {
        id: 'first',
        attempt: 1,
        metadata: { ...meta, ...extra },
      }),
    ).toThrow()
    expect(() => account({ ...a, job: { ...a.job, ...extra } }, key)).toThrow()
  })
  it('enforces byte bounds, partition, labels and sender shape', () => {
    const a = fresh()
    entry({ ...indexed, subject: 'é'.repeat(16384) }, a)
    for (const patch of [
      { subject: 'é'.repeat(16385) },
      { senderName: 'a'.repeat(1025) },
      { senderAddress: 'x\n@y' },
      { labels: ['INBOX', 'INBOX'] },
      { labels: ['CUSTOM'] },
      { internalMs: NaN },
      { fetchedAt: 1 },
      { partition: 'b'.repeat(64) },
      { id: '!' },
      { id: 'x'.repeat(129) },
      { state: 'other' },
    ])
      expect(() => entry({ ...indexed, ...patch }, a)).toThrow()
    for (const patch of [
      { attempts: -1 },
      { attempts: 4 },
      { attempts: 1.5 },
      { state: 'failed', failure: 'details' },
    ])
      expect(() => entry({ ...pending, ...patch }, a)).toThrow()
  })
  it('denies malformed controls, deadlines and checkpoints', () => {
    const a = fresh()
    for (const patch of [
      { key: 'root' },
      { expiresAt: a.expiresAt + 1 },
      { generation: 'fake' },
      { consentAt: 0 },
      { token: 'x' },
    ])
      expect(() => account({ ...a, ...patch }, key)).toThrow()
    for (const patch of [
      { limit: 5001 },
      { limit: 0 },
      { state: 'completed' },
      { scope: 'all' },
      { runId: a.generation },
      { cursor: 'x' },
      { restarts: 2 },
      { schema: 2 },
      { listAttempts: 4 },
      { selectedCount: 101 },
      { reservations: 20001 },
      { seen: ['x'] },
      { reason: 'private' },
    ])
      expect(() =>
        account({ ...a, job: { ...a.job, ...patch } }, key),
      ).toThrow()
    expect(() => root({ ...a, key: 'root' })).toThrow()
  })
  it('counts unique selections and blocks repeated cursors or invalid coverage', () => {
    const a = fresh()
    Object.assign(a.job, {
      state: 'discovering',
      runId: crypto.randomUUID(),
      listAttempts: 1,
      reservations: 1,
    })
    const rows = register(a, new Set(), ['first', 'first'], 'next', key)
    advance(a.job, rows.length, 0)
    expect(summary(a, rows)).toMatchObject({
      pending: 1,
      duplicates: 1,
      discovered: 1,
    })
    expect(() => summary(a, [])).toThrow()
    expect(() => summary(a, [indexed])).toThrow()
    expect(() => register(a, new Set(), [], null, null)).toThrow()
    advance(a.job, 0, 0)
    a.job.listAttempts = 1
    expect(() => register(a, new Set(), [], 'next', key)).toThrow()
    expect(() =>
      settle(a, pending, { id: 'first', attempt: 2, failure: 'missing' }),
    ).toThrow()
  })
})

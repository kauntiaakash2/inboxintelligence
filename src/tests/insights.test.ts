import { expect, it } from 'vitest'
import { insights } from '../features/analytics/insights'
import { classify } from '../features/classification/classify'
import type { ClassifiedMessage } from '../domain/models'

function message(id: string, receivedAt: string, labels = ['INBOX']) {
  const base = {
    id,
    sender: { id: 'a@example.test', name: 'A', address: 'a@example.test' },
    subject: 'Big sale',
    snippet: '',
    receivedAt,
    labels,
    unread: labels.includes('UNREAD'),
  }
  return { ...base, classification: classify(base) } as ClassifiedMessage
}
const zone = 'UTC'
it('counts days in the chosen time zone', () => {
  const late = message('a', '2026-10-01T20:30:00.000Z')
  expect(insights([late], 'all', 'UTC').bars[0]?.from).toBe('2026-10-01')
  expect(insights([late], 'all', 'Asia/Kolkata').bars[0]?.from).toBe(
    '2026-10-02',
  )
})
it('shows quiet days as zero instead of leaving them out', () => {
  const view = insights(
    [
      message('a', '2026-10-01T10:00:00.000Z'),
      message('b', '2026-10-04T10:00:00.000Z'),
    ],
    'all',
    zone,
  )
  expect(view.bars.map((bar) => bar.count)).toEqual([1, 0, 0, 1])
})
it('measures a range back from the newest loaded message', () => {
  const view = insights(
    [
      message('old', '2026-09-01T10:00:00.000Z'),
      message('edge', '2026-10-25T00:00:00.000Z'),
      message('new', '2026-10-31T23:59:00.000Z'),
    ],
    7,
    zone,
  )
  expect(view).toMatchObject({
    total: 2,
    loaded: 3,
    from: '2026-10-25',
    to: '2026-10-31',
  })
})
it('covers every message once when bars span several days', () => {
  const messages = Array.from({ length: 200 }, (_, n) =>
    message('m' + n, new Date(Date.UTC(2020, 0, 1 + n * 11)).toISOString()),
  )
  const view = insights(messages, 'all', zone)
  expect(view.bars.length).toBeLessThanOrEqual(31)
  expect(view.barDays).toBeGreaterThan(1)
  expect(view.bars.reduce((sum, bar) => sum + bar.count, 0)).toBe(200)
})
it('keeps mail you sent out of received counts and sender ranks', () => {
  const view = insights(
    [
      message('in', '2026-10-01T10:00:00.000Z', ['INBOX', 'UNREAD']),
      message('out', '2026-10-01T11:00:00.000Z', ['SENT']),
      message('self', '2026-10-01T12:00:00.000Z', ['SENT', 'INBOX']),
      message('draft', '2026-10-01T13:00:00.000Z', ['DRAFT']),
    ],
    'all',
    zone,
  )
  expect(view).toMatchObject({ total: 2, sent: 2, drafts: 1, unread: 1 })
  expect(view.senders[0]?.count).toBe(2)
})
it('has no percentages without a denominator', () => {
  const view = insights([], 30, zone)
  expect(view).toMatchObject({
    total: 0,
    from: null,
    bars: [],
    correctedShare: null,
    newSenderShare: null,
  })
})
it('leaves out impossible dates instead of failing or hiding real mail', () => {
  const now = Date.parse('2026-10-20T12:00:00.000Z')
  const messages = [
    message('a', '2026-10-19T10:00:00.000Z'),
    message('b', '2031-01-01T10:00:00.000Z'),
    message('c', new Date(8640000000000000).toISOString()),
    message('d', new Date(0).toISOString()),
  ]
  const view = insights(messages, 7, zone, now)
  expect(view.to).toBe('2026-10-19')
  expect(view.total).toBe(1)
  expect(view.misdated).toBe(3)
  expect(insights(messages, 'all', zone, now).total).toBe(1)
  expect(insights(messages.slice(1), 'all', zone, now).bars).toEqual([])
})

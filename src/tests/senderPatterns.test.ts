import { expect, it } from 'vitest'
import { classify } from '../features/classification/classify'
import {
  describeSender,
  profileSenders,
  retrievalPlan,
  subjectTemplate,
} from '../features/patterns/senderPatterns'
import type { ClassifiedMessage } from '../domain/models'

function message(n: number, subject: string, sender = 'shop@example.test') {
  const base = {
    id: 'm' + n,
    sender: { id: sender, name: 'Shop', address: sender },
    subject,
    snippet: '',
    receivedAt: new Date(Date.UTC(2026, 9, 1 + n)).toISOString(),
    labels: [],
    unread: false,
  }
  return { ...base, classification: classify(base) } as ClassifiedMessage
}
const regular = Array.from({ length: 6 }, (_, n) =>
  message(n, `Big sale number ${n}`),
)

it('reduces subjects to a template without numbers or reply prefixes', () => {
  expect(subjectTemplate('Re: FWD: Order #4821 has shipped')).toBe(
    subjectTemplate('Order #99 has shipped'),
  )
  expect(subjectTemplate('Invoice ready')).not.toBe(
    subjectTemplate('Order shipped'),
  )
  expect(subjectTemplate('注文 12 発送')).toBe(subjectTemplate('注文 3 発送'))
})
it('describes a regular sender with counts and the usual category', () => {
  const profiles = profileSenders(regular)
  const view = describeSender(regular[5]!, profiles)
  expect(view).toMatchObject({ count: 6, usual: 'Promotions', novelty: null })
  expect(view.share).toBe(1)
})
it('flags only the first message from a sender as new', () => {
  const profiles = profileSenders(regular)
  expect(describeSender(regular[0]!, profiles).novelty).toBe('new-sender')
  expect(describeSender(regular[1]!, profiles).novelty).toBeNull()
})
it('flags a subject unlike everything earlier from a regular sender', () => {
  const odd = message(9, 'Password reset required')
  const later = message(10, 'Password reset required')
  const profiles = profileSenders([...regular, odd, later])
  expect(describeSender(odd, profiles).novelty).toBe('new-subject')
  expect(describeSender(later, profiles).novelty).toBeNull()
  // The older mail did not become odd because of what came after it.
  expect(describeSender(regular[5]!, profiles).novelty).toBeNull()
})
it('does not judge subjects from a sender it hardly knows', () => {
  const few = [message(0, 'One thing'), message(1, 'Another matter')]
  expect(describeSender(few[1]!, profileSenders(few)).novelty).toBeNull()
})
it('never treats a display name as identity', () => {
  const fake = message(9, 'Big sale number 9', 'attacker@example.test')
  const view = describeSender(fake, profileSenders([...regular, fake]))
  expect(view).toMatchObject({ count: 1, novelty: 'new-sender' })
})
it('does not group messages whose sender could not be read', () => {
  const unknown = [1, 2].map((n) => ({
    ...message(n, 'Hello'),
    sender: { id: 'unknown:m' + n, name: 'Unknown sender', address: '' },
  }))
  expect(describeSender(unknown[0]!, profileSenders(unknown)).count).toBe(1)
})
it('would read more for anything unfamiliar and never hides mail', () => {
  const odd = message(9, 'Password reset required')
  const all = [...regular, odd]
  const plan = retrievalPlan(all, profileSenders(all))
  expect(plan.metadataOnly + plan.wouldRead).toBe(all.length)
  expect(plan.decisions.get(odd.id)).toMatchObject({ read: true })
  expect(plan.decisions.get(regular[4]!.id)).toMatchObject({ read: false })
  expect(plan.version).toBe('shadow-1')
})
it('stays fast for 5,000 messages from few senders', () => {
  const many = Array.from({ length: 5000 }, (_, n) =>
    message(
      n % 300,
      `Topic ${'abcdefghij'[n % 10]} ${n}`,
      `s${n % 5}@example.test`,
    ),
  ).map((m, n) => ({ ...m, id: 'x' + n }))
  const start = performance.now()
  retrievalPlan(many, profileSenders(many))
  expect(performance.now() - start).toBeLessThan(500)
})

import type { ClassifiedMessage } from '../../domain/models'
import { describeSender, profileSenders } from '../patterns/senderPatterns'
import { summarize } from './summarize'

export const ranges = [7, 30, 90, 'all'] as const
export type Range = (typeof ranges)[number]
const dayMs = 86400000
const latest = Date.UTC(9999, 0, 1)
const maxBars = 31
const earliest = Date.UTC(1990, 0, 1)
const ordinal = (day: string) => Date.parse(day + 'T00:00:00Z') / dayMs
const dayOf = (value: number) =>
  new Date(value * dayMs).toISOString().slice(0, 10)

/**
 * Counts for loaded mail only. A range ends at the newest loaded message, so
 * an older sample is not reported as an empty month. Dates before 1990 or more
 * than a day after `now` are left out, so one bad date cannot move the range.
 */
export function insights(
  messages: readonly ClassifiedMessage[],
  range: Range,
  timeZone?: string,
  now = Infinity,
) {
  // en-CA writes dates as YYYY-MM-DD.
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const plausible = messages.filter(({ receivedAt }) => {
    const time = Date.parse(receivedAt)
    return time >= earliest && time <= Math.min(now + dayMs, latest)
  })
  const dated = plausible.map((message) => ({
    message,
    day: ordinal(format.format(new Date(message.receivedAt))),
  }))
  const end = dated.reduce((max, { day }) => Math.max(max, day), -Infinity)
  const inRange = dated.filter(
    ({ day }) => range === 'all' || day > end - range,
  )
  const has = (message: ClassifiedMessage, label: string) =>
    message.labels.includes(label)
  // A message sent to yourself is both sent and received.
  const received = inRange.filter(
    ({ message }) =>
      !has(message, 'DRAFT') &&
      (!has(message, 'SENT') || has(message, 'INBOX')),
  )
  const start =
    range === 'all'
      ? received.reduce((min, { day }) => Math.min(min, day), end)
      : end - range + 1
  const span = received.length ? end - start + 1 : 0
  const barDays =
    [1, 7, 30, 90, 365].find((size) => span / size <= maxBars) ??
    Math.ceil(span / maxBars)
  const bars = Array.from({ length: Math.ceil(span / barDays) }, (_, n) => ({
    from: dayOf(start + n * barDays),
    to: dayOf(Math.min(end, start + (n + 1) * barDays - 1)),
    count: 0,
  }))
  for (const { day } of received)
    bars[Math.floor((day - start) / barDays)]!.count++
  const selected = received.map(({ message }) => message)
  // Novelty depends on all loaded history, not only the chosen range.
  const profiles = profileSenders(messages)
  const share = (count: number) =>
    selected.length ? count / selected.length : null
  const corrected = selected.filter((m) => m.classification.corrected).length
  const fromNew = selected.filter(
    (m) => describeSender(m, profiles).novelty === 'new-sender',
  ).length
  return {
    ...summarize(selected),
    loaded: messages.length,
    misdated: messages.length - plausible.length,
    from: span ? dayOf(start) : null,
    to: span ? dayOf(end) : null,
    bars,
    barDays,
    sent: inRange.filter(({ message }) => has(message, 'SENT')).length,
    drafts: inRange.filter(({ message }) => has(message, 'DRAFT')).length,
    corrected,
    correctedShare: share(corrected),
    newSenders: fromNew,
    newSenderShare: share(fromNew),
    profiles,
  }
}

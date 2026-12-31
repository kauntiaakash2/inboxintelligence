import { useMemo, useState } from 'react'
import type { ClassifiedMessage, EmailCategory } from '../../domain/models'
import type { UserPreferences } from '../../domain/preferences'
import type { calculateMetrics } from '../../services/metrics'
import { orderCategories } from '../onboarding/personalize'
import { retrievalPlan } from '../patterns/senderPatterns'
import { insights, ranges, type Range } from './insights'

const day = (value: string) =>
  new Date(value + 'T00:00:00Z').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
const percent = (value: number | null) =>
  value === null ? 'not available' : `${Math.round(value * 100)}%`

export function InsightsView({
  messages,
  isLive,
  sourceLabel,
  preferences,
  metrics,
  onOpenCategory,
  onOpenHigh,
}: {
  messages: readonly ClassifiedMessage[]
  isLive: boolean
  sourceLabel: string
  preferences: UserPreferences | null
  metrics: ReturnType<typeof calculateMetrics>
  onOpenCategory: (category: EmailCategory) => void
  onOpenHigh: () => void
}) {
  const [range, setRange] = useState<Range>('all')
  // Demo dates are fixed, so only real mail is compared with the clock.
  const [now] = useState(() => (isLive ? Date.now() : Infinity))
  const stats = useMemo(
    () => insights(messages, range, undefined, now),
    [messages, range, now],
  )
  const plan = useMemo(
    () => retrievalPlan(messages, stats.profiles),
    [messages, stats.profiles],
  )
  const shown = orderCategories(stats.categories, preferences)
  const most = Math.max(1, ...shown.map((item) => item.count))
  const busiest = Math.max(1, ...stats.bars.map((bar) => bar.count))
  const label = (bar: (typeof stats.bars)[number]) =>
    bar.from === bar.to ? day(bar.from) : `${day(bar.from)} to ${day(bar.to)}`
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return (
    <div className="analytics-grid">
      <div className="insights-summary">
        <label>
          Period{' '}
          <select
            value={range}
            onChange={(event) =>
              setRange(
                ranges.find((item) => String(item) === event.target.value) ??
                  'all',
              )
            }
          >
            {ranges.map((item) => (
              <option key={item} value={item}>
                {item === 'all' ? 'All loaded mail' : `Last ${item} days`}
              </option>
            ))}
          </select>
        </label>
        <span>{stats.total} received</span>
        <span>{stats.unread} unread</span>
        <button className="text-button" onClick={onOpenHigh}>
          {stats.high} high priority
        </button>
        <span>{stats.unknown} unknown</span>
        {stats.sent > 0 && <span>{stats.sent} sent by you</span>}
        <span>
          {stats.from && stats.to
            ? `${day(stats.from)} – ${day(stats.to)}`
            : 'No received messages loaded'}
          {stats.misdated > 0 &&
            ` · ${stats.misdated} left out because the date is impossible`}
        </span>
      </div>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Category breakdown</h2>
            <p>Received messages per category · {sourceLabel}.</p>
          </div>
        </div>
        {shown.map((item, index) => (
          <button
            className="analytics-bar"
            key={item.name}
            onClick={() => onOpenCategory(item.name)}
          >
            <span>{item.name}</span>
            <span className="bar-track">
              <span
                className={`color-bg-${index % 5}`}
                style={{ width: `${(item.count / most) * 100}%` }}
              />
            </span>
            <strong>{item.count}</strong>
          </button>
        ))}
      </section>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Top senders</h2>
            <p>
              {isLive ? 'Loaded' : 'Synthetic'} message counts by address. A
              high count does not mean important.
            </p>
          </div>
        </div>
        {stats.senders.slice(0, 8).map((sender, index) => {
          const profile = stats.profiles.get(sender.id)
          return (
            <div className="sender-row" key={sender.id}>
              <span className={`avatar avatar-${index % 4}`}>
                {sender.name[0]}
              </span>
              <strong>{sender.name}</strong>
              <span className="sender-count">
                {sender.count} messages
                {profile &&
                  ` · ${profile.usual} ${Math.round(profile.share * 100)}%`}
              </span>
            </div>
          )
        })}
      </section>
      <section className="panel trend-panel">
        <div className="panel-heading">
          <div>
            <h2>Inbox rhythm</h2>
            <p>
              Received messages · {sourceLabel} ·{' '}
              {stats.barDays === 1
                ? 'each bar is one day'
                : `each bar covers ${stats.barDays} days`}{' '}
              · {zone} time.
            </p>
          </div>
        </div>
        <div
          className="trend-chart"
          role="img"
          aria-label={
            stats.bars
              .map((bar) => `${label(bar)}: ${bar.count} messages`)
              .join('; ') || 'No messages'
          }
        >
          {stats.bars.map((bar) => (
            <div key={bar.from} title={`${label(bar)}: ${bar.count} messages`}>
              <span style={{ height: `${(bar.count / busiest) * 100}%` }} />
              <small>{bar.from.slice(-2)}</small>
            </div>
          ))}
        </div>
        <p className="chart-caption">
          {isLive
            ? 'Counts cover loaded messages only, not your whole mailbox. A period ends at the newest loaded message.'
            : 'This fixture has four messages per day. It demonstrates aggregation, not a real behavioral trend.'}
        </p>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>Attention & efficiency</h2>
            <p>
              {isLive
                ? 'Priorities for loaded messages. Retrieval counts cover the live sample only.'
                : 'Deterministic priority rules and simulated retrieval.'}
            </p>
          </div>
        </div>
        {stats.priorities.map((item) => (
          <div className="metric-row" key={item.name}>
            <span className={`priority priority-${item.name.toLowerCase()}`}>
              {item.name} priority
            </span>
            <strong>{item.count}</strong>
          </div>
        ))}
        <div className="metric-row">
          <span>First message from a sender</span>
          <strong>
            {stats.newSenders} · {percent(stats.newSenderShare)}
          </strong>
        </div>
        <div className="metric-row">
          <span>Changed by you, of {stats.total} received</span>
          <strong>
            {stats.corrected} · {percent(stats.correctedShare)}
          </strong>
        </div>
        {isLive && (
          <div className="metric-row">
            <span>Body requests during inbox sync</span>
            <strong>{metrics.bodyRequests}</strong>
          </div>
        )}
        <div className="metric-row">
          <span>An adaptive reader would open (simulated)</span>
          <strong>
            {plan.wouldRead} of {messages.length}
          </strong>
        </div>
        <p className="quiet-note">
          The simulated line is an experiment. Nothing is opened, hidden or
          skipped because of it. No accuracy, saving or cost has been measured.
        </p>
      </section>
    </div>
  )
}

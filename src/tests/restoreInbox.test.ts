import { describe, expect, it, vi } from 'vitest'
import {
  hydrateMetadata,
  normalizeGmailMetadata,
  projectMetadata,
} from '../repositories/gmailMetadata'
import {
  describeRestored,
  restoreInbox,
  type Restored,
} from '../services/restoreInbox'
import { mergeMessages } from '../features/inbox/mergeMessages'
import { classify } from '../features/classification/classify'
import type { ClassifiedMessage } from '../domain/models'
import { cachedRow, cacheSummary, fakeCache } from './cacheFixtures'
import { gmailMetadata } from './googleFixtures'

const message = (
  id: string,
  receivedAt: string,
  subject = 'Hello',
): ClassifiedMessage => {
  const value = {
    id,
    receivedAt,
    subject,
    sender: { id: 's@example.test', name: 'S', address: 's@example.test' },
    snippet: '',
    labels: [],
    unread: false,
  }
  return { ...value, classification: classify(value) }
}

describe('hydrating saved metadata', () => {
  it('round-trips a normalized message through the durable projection', () => {
    const live = normalizeGmailMetadata(gmailMetadata('one'), 'one')
    expect(hydrateMetadata({ id: 'one', ...projectMetadata(live) })).toEqual(
      live,
    )
  })
  it('keeps the unknown-sender convention without inventing an address', () => {
    const row = cachedRow(1, {
      senderName: 'Unknown sender',
      senderAddress: '',
    })
    expect(hydrateMetadata(row).sender).toEqual({
      id: 'unknown:' + row.id,
      name: 'Unknown sender',
      address: '',
    })
  })
})

describe('restoring in batches', () => {
  it('publishes the newest 100 before scanning the summary', async () => {
    const cache = fakeCache(250)
    const seen: Restored[] = []
    await restoreInbox(cache, new AbortController().signal, (value) => {
      if (!seen.length) expect(cache.summary).not.toHaveBeenCalled()
      seen.push(value)
    })
    expect(seen[0]?.messages).toHaveLength(100)
    expect(seen[0]?.messages[0]?.id).toBe('m0000')
    expect(seen[0]?.complete).toBe(false)
    const last = seen.at(-1)
    expect(last?.complete).toBe(true)
    expect(new Set(last?.messages.map((m) => m.id)).size).toBe(250)
    expect(last?.coverage?.indexed).toBe(250)
  })
  it.each([0, 1, 99, 100, 101, 5000])(
    'loads exactly %i saved messages',
    async (total) => {
      let last: Restored | undefined
      await restoreInbox(
        fakeCache(total),
        new AbortController().signal,
        (value) => {
          last = value
        },
      )
      expect(last?.complete).toBe(true)
      expect(last?.messages).toHaveLength(total)
    },
  )
  it('stops publishing after an abort', async () => {
    const stop = new AbortController()
    const publish = vi.fn(() => stop.abort())
    await expect(
      restoreInbox(fakeCache(300), stop.signal, publish),
    ).rejects.toThrow()
    expect(publish).toHaveBeenCalledTimes(1)
  })
  it('times the first batch and the full restore separately', async () => {
    let clock = 0
    let last: Restored | undefined
    await restoreInbox(
      fakeCache(150),
      new AbortController().signal,
      (value) => {
        last = value
      },
      () => (clock += 10),
    )
    expect(last?.firstBatchMs).toBe(10)
    expect(last?.totalMs).toBeGreaterThan(10)
  })
})

describe('merging with the live sample', () => {
  it('keeps one copy per ID, prefers live data and sorts newest first', () => {
    const live = [message('b', '2026-11-02T00:00:00.000Z', 'Live')]
    const saved = [
      message('c', '2026-11-03T00:00:00.000Z'),
      message('b', '2026-11-02T00:00:00.000Z', 'Saved'),
      message('a', '2026-11-02T00:00:00.000Z'),
    ]
    const merged = mergeMessages(live, saved)
    expect(merged.map((m) => m.id)).toEqual(['c', 'a', 'b'])
    expect(merged[2]?.subject).toBe('Live')
  })
})

describe('describing restored coverage', () => {
  const restored = (
    loaded: number,
    overrides: Parameters<typeof cacheSummary>[1] = {},
  ): Restored => ({
    messages: Array.from({ length: loaded }, (_, i) =>
      message('m' + i, '2026-11-02T00:00:00.000Z'),
    ),
    coverage: cacheSummary(200, overrides),
    complete: true,
    firstBatchMs: 1,
    totalMs: 2,
  })
  it('reports loaded, saved, failed and pending counts', () => {
    const text = describeRestored(
      restored(100, { failed: 3, pending: 4, stop: 'open', state: 'paused' }),
    )
    expect(text).toContain('100 of 200 saved messages loaded')
    expect(text).toContain('3 failed')
    expect(text).toContain('4 pending')
    expect(text).toContain('Import incomplete')
  })
  it('distinguishes the import limit from the end of the listing', () => {
    expect(describeRestored(restored(200, { stop: 'cap' }))).toContain(
      'import limit',
    )
    expect(describeRestored(restored(200, { stop: 'exhausted' }))).toContain(
      'end of the listing',
    )
  })
  it('warns that saved copies can be out of date', () => {
    expect(describeRestored(restored(200))).toContain('may be out of date')
  })
  it('says when nothing is saved', () => {
    expect(
      describeRestored({
        ...restored(0),
        coverage: cacheSummary(0, { stop: 'open', state: 'preparing' }),
      }),
    ).toBe('No saved messages yet.')
  })
})

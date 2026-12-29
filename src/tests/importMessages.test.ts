import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  describeImport,
  importMessages,
  type ImportRunner,
} from '../services/importMessages'
import type { Restored } from '../services/restoreInbox'
import { cachedRow, cacheSummary, importProgress } from './cacheFixtures'

const base: Restored = {
  messages: [],
  coverage: cacheSummary(0, { state: 'preparing', stop: 'open' }),
  complete: true,
  firstBatchMs: 1,
  totalMs: 1,
}
afterEach(() => vi.useRealTimers())

describe('publishing committed messages', () => {
  it('adds only committed rows and finishes with the final coverage', async () => {
    const seen: Restored[] = []
    const run: ImportRunner['run'] = async (options) => {
      options.committed?.([cachedRow(0), cachedRow(1)])
      return importProgress(2, { state: 'completed', stop: 'exhausted' })
    }
    await importMessages({ run }, base, {
      signal: new AbortController().signal,
      publish: (value) => seen.push(value),
    })
    const last = seen.at(-1)
    expect(last?.messages.map((m) => m.id)).toEqual(['m0000', 'm0001'])
    expect(last?.messages[0]?.classification.category).toBeTruthy()
    expect(last?.coverage).toMatchObject({
      state: 'completed',
      indexed: 2,
      newest: cachedRow(0).fetchedAt,
    })
    expect(base.messages).toEqual([])
  })
  it('groups frequent progress into timed updates', async () => {
    vi.useFakeTimers()
    const publish = vi.fn()
    let finish = () => {}
    const run: ImportRunner['run'] = async (options) => {
      for (let n = 0; n < 50; n++) {
        options.committed?.([cachedRow(n)])
        options.progress?.(importProgress(n + 1))
      }
      await new Promise<void>((resolve) => (finish = resolve))
      return importProgress(50)
    }
    const done = importMessages({ run }, base, {
      signal: new AbortController().signal,
      publish,
    })
    await vi.advanceTimersByTimeAsync(1000)
    expect(publish).toHaveBeenCalledTimes(1)
    expect(publish.mock.calls[0]?.[0].messages).toHaveLength(50)
    finish()
    await done
    expect(publish).toHaveBeenCalledTimes(2)
  })
  it('keeps already committed rows when the run fails', async () => {
    const publish = vi.fn()
    const run: ImportRunner['run'] = async (options) => {
      options.committed?.([cachedRow(0)])
      options.progress?.(importProgress(1))
      throw new Error('stopped')
    }
    await expect(
      importMessages({ run }, base, {
        signal: new AbortController().signal,
        publish,
      }),
    ).rejects.toThrow('stopped')
    expect(publish.mock.lastCall?.[0].messages).toHaveLength(1)
  })
})

describe('choosing import controls', () => {
  const state = (
    overrides: Parameters<typeof cacheSummary>[1],
    running = false,
  ) => describeImport(cacheSummary(10, overrides), running)
  it('offers start only before the first run', () => {
    expect(state({ state: 'preparing', stop: 'open' })).toMatchObject({
      action: 'start',
      cancel: false,
    })
  })
  it('offers pause and cancel, not start, while running', () => {
    expect(state({ state: 'importing', stop: 'open' }, true)).toMatchObject({
      action: 'pause',
      cancel: true,
    })
  })
  it.each(['paused', 'interrupted', 'importing', 'discovering'] as const)(
    'offers resume for an idle %s job',
    (value) => {
      expect(
        state({ state: value, stop: 'open', reason: 'user' }),
      ).toMatchObject({ action: 'resume', cancel: true })
    },
  )
  it.each(['budget', 'invalidPage'] as const)(
    'explains that %s needs a new import',
    (reason) => {
      const result = state({ state: 'failed', stop: 'open', reason })
      expect(result.action).toBeNull()
      expect(result.text).toContain('Clear current cache')
    },
  )
  it('offers retry only for failures that can succeed', () => {
    const failed = { state: 'completedWithFailures', failed: 3 } as const
    expect(state({ ...failed, retryable: 2 }).action).toBe('retry')
    expect(state({ ...failed, retryable: 0 }).action).toBeNull()
  })
  it.each(['completed', 'cancelled'] as const)(
    'offers nothing to resume after %s',
    (value) => {
      expect(state({ state: value })).toMatchObject({
        action: null,
        cancel: false,
      })
    },
  )
  it('explains permission and wait stops', () => {
    expect(
      state({ state: 'failed', stop: 'open', reason: 'permission' }).text,
    ).toContain('refused')
    expect(
      state({
        state: 'paused',
        stop: 'open',
        reason: 'rate',
        retryAfterMs: Date.UTC(2026, 11, 29, 12),
      }).text,
    ).toContain('asked the app to wait until')
  })
})

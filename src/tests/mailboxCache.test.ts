import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { GmailAuthorization } from '../services/gmailAuthorization'
import { fakeGoogle } from './googleFixtures'
import { useMailboxCache } from '../hooks/useMailboxCache'
import {
  EnrollmentError,
  GmailCacheBridge,
} from '../repositories/gmailCacheBridge'
import { IdentityError } from '../services/gmailIdentity'
import { CacheError } from '../repositories/mailCache/contracts'
import {
  cachedRow,
  cacheSummary,
  fakeCache,
  importProgress,
} from './cacheFixtures'

afterEach(() => vi.restoreAllMocks())
async function setup() {
  const google = fakeGoogle()
  const auth = new GmailAuthorization({
    clientId: 'synthetic',
    load: async () => google.provider,
  })
  await auth.prepare()
  auth.authorize()
  google.grant()
  const clear = vi.fn()
  const hook = renderHook(() => useMailboxCache(auth, clear))
  return { ...hook, auth, google, clear }
}
it.each([
  [new IdentityError('missing'), 'continuity'],
  [new IdentityError('mismatch'), 'continuity'],
  [new IdentityError('forbidden'), 'verification failed'],
  [new CacheError('stale'), 'access denied'],
  [new CacheError('unavailable'), 'storage unavailable'],
  [new EnrollmentError('expired'), 'Consent expired'],
  [new EnrollmentError('cleanup'), 'Cleanup failed'],
  [new EnrollmentError('absent'), 'No enrollment'],
  [new EnrollmentError('existing'), 'Already enrolled'],
] as const)(
  'keeps the live sample independent of %s',
  async (error, message) => {
    const { result, auth, clear } = await setup()
    vi.spyOn(GmailCacheBridge.prototype, 'workspace').mockRejectedValueOnce(
      error,
    )
    await act(() => result.current.perform('restore'))
    expect(result.current.notice).toContain(message)
    expect(result.current.status).toBeNull()
    expect(clear).not.toHaveBeenCalled()
    auth.dispose()
  },
)
it.each(['unmount', 'disconnect', 'expiry'])(
  'aborts admission on %s and suppresses late results',
  async (reason) => {
    const { result, auth, unmount, google } = await setup()
    const spy = vi
      .spyOn(GmailCacheBridge.prototype, 'workspace')
      .mockImplementationOnce(
        (_action, signal) =>
          new Promise((_, reject) =>
            signal.addEventListener('abort', () =>
              reject(new Error('private canary')),
            ),
          ),
      )
    let task: Promise<void> | undefined
    act(() => {
      task = result.current.perform('enable')
    })
    const signal = spy.mock.calls[0]?.[1]
    expect(signal?.aborted).toBe(false)
    await act(async () => {
      if (reason === 'unmount') unmount()
      else if (reason === 'expiry') auth.invalidate()
      else await auth.disconnect(false)
      await task
    })
    expect(signal?.aborted).toBe(true)
    expect(google.provider.revoke).not.toHaveBeenCalled()
    expect(result.current.notice).toBe('')
    expect(result.current.status).toBeNull()
    auth.dispose()
  },
)

type View = Awaited<ReturnType<GmailCacheBridge['workspace']>>
function admit(total: number, overrides: Partial<View> = {}) {
  const view = {
    ...fakeCache(total),
    status: vi.fn(async () => ({
      expiresAt: Date.now() + 86400000,
      limit: 5000,
    })),
    renew: vi.fn(),
    clear: vi.fn(async () => {}),
    run: vi.fn(),
    refresh: vi.fn(),
    corrections: vi.fn(async () => []),
    correct: vi.fn(),
    cancel: vi.fn(),
    close: vi.fn(),
    ...overrides,
  } satisfies View
  vi.spyOn(GmailCacheBridge.prototype, 'workspace').mockResolvedValueOnce(view)
  return view
}
it('restores saved messages after an explicit unlock without starting an import', async () => {
  const { result, auth } = await setup()
  const view = admit(150)
  expect(result.current.restored).toBeNull()
  await act(() => result.current.perform('restore'))
  await waitFor(() => expect(result.current.restored?.complete).toBe(true))
  expect(result.current.restored?.messages).toHaveLength(150)
  expect(view.run).not.toHaveBeenCalled()
  auth.dispose()
})
it.each(['lock', 'disconnect', 'clear'])(
  'drops saved messages on %s',
  async (reason) => {
    const { result, auth } = await setup()
    admit(3)
    await act(() => result.current.perform('restore'))
    await waitFor(() => expect(result.current.restored?.complete).toBe(true))
    await act(async () => {
      if (reason === 'disconnect') await auth.disconnect(false)
      else await result.current.perform(reason === 'lock' ? 'lock' : 'clear')
    })
    expect(result.current.restored).toBeNull()
    auth.dispose()
  },
)
it('locks and drops partial results when a later batch is damaged, keeping the live sample', async () => {
  const { result, auth, clear } = await setup()
  const good = fakeCache(150)
  admit(150, {
    read: vi.fn<View['read']>(async (take, before) => {
      if (before) throw new CacheError('invalid')
      return good.read(take)
    }),
  })
  await act(() => result.current.perform('restore'))
  await waitFor(() =>
    expect(result.current.notice).toContain('failed validation'),
  )
  expect(result.current.restored).toBeNull()
  expect(result.current.status).toBeNull()
  expect(clear).not.toHaveBeenCalled()
  auth.dispose()
})
it('hides saved messages on page exit until the cache is verified again', async () => {
  const { result, auth } = await setup()
  let release = () => {}
  const view = admit(3)
  await act(() => result.current.perform('restore'))
  await waitFor(() => expect(result.current.restored?.complete).toBe(true))
  act(() => {
    window.dispatchEvent(new Event('pagehide'))
  })
  expect(result.current.restored).toBeNull()
  const info = await view.status()
  vi.mocked(view.status).mockImplementationOnce(
    () => new Promise((resolve) => (release = () => resolve(info))),
  )
  act(() => {
    window.dispatchEvent(new Event('pageshow'))
  })
  expect(result.current.restored).toBeNull()
  await act(async () => release())
  await waitFor(() => expect(result.current.restored?.messages).toHaveLength(3))
  auth.dispose()
})

async function unlocked(overrides: Partial<View>, total = 0) {
  const context = await setup()
  const view = admit(total, overrides)
  await act(() => context.result.current.perform('restore'))
  await waitFor(() =>
    expect(context.result.current.restored?.complete).toBe(true),
  )
  return { ...context, view }
}
it('imports only after an explicit start and shows committed messages', async () => {
  const run = vi.fn<View['run']>(async (options) => {
    options.committed?.([cachedRow(0)])
    return importProgress(1, { state: 'completed', stop: 'exhausted' })
  })
  const { result, auth } = await unlocked({ run })
  expect(run).not.toHaveBeenCalled()
  await act(() => result.current.startImport())
  expect(run).toHaveBeenCalledTimes(1)
  expect(result.current.restored?.messages).toHaveLength(1)
  expect(result.current.importing).toBe(false)
  auth.dispose()
})
it('does not start a second import while one is running', async () => {
  const run = vi.fn<View['run']>(
    ({ signal }) =>
      new Promise((resolve) =>
        signal.addEventListener('abort', () =>
          resolve(importProgress(0, { state: 'paused', reason: 'user' })),
        ),
      ),
  )
  const { result, auth } = await unlocked({ run })
  let task: Promise<void> | undefined
  act(() => {
    task = result.current.startImport()
  })
  expect(result.current.importing).toBe(true)
  await act(() => result.current.startImport())
  expect(run).toHaveBeenCalledTimes(1)
  await act(async () => {
    result.current.pauseImport()
    await task
  })
  expect(result.current.importing).toBe(false)
  expect(result.current.restored?.coverage?.state).toBe('paused')
  auth.dispose()
})
it('pauses the import when the page is left', async () => {
  let stopped = false
  const run = vi.fn<View['run']>(
    ({ signal }) =>
      new Promise((resolve) =>
        signal.addEventListener('abort', () => {
          stopped = true
          resolve(importProgress(0, { state: 'paused', reason: 'user' }))
        }),
      ),
  )
  const { result, auth } = await unlocked({ run })
  await act(async () => {
    const task = result.current.startImport()
    window.dispatchEvent(new Event('pagehide'))
    await task
  })
  expect(stopped).toBe(true)
  auth.dispose()
})
it.each([
  ['busy', 'another tab'],
  ['quota', 'storage is full'],
] as const)(
  'keeps the cache unlocked when an import stops with %s',
  async (code, message) => {
    const run = vi.fn<View['run']>().mockRejectedValue(new CacheError(code))
    const { result, auth } = await unlocked({ run }, 2)
    await act(() => result.current.startImport())
    expect(result.current.notice).toContain(message)
    expect(result.current.restored?.messages).toHaveLength(2)
    expect(result.current.status).not.toBeNull()
    auth.dispose()
  },
)
it('locks when an import finds the cache was replaced', async () => {
  const run = vi.fn<View['run']>().mockRejectedValue(new CacheError('stale'))
  const { result, auth, clear } = await unlocked({ run }, 2)
  await act(() => result.current.startImport())
  expect(result.current.restored).toBeNull()
  expect(clear).toHaveBeenCalledTimes(1)
  expect(result.current.status).toBeNull()
  auth.dispose()
})
it('ignores a late import result after disconnect', async () => {
  let release = () => {}
  const run = vi.fn<View['run']>(async (options) => {
    await new Promise<void>((resolve) => (release = resolve))
    options.committed?.([cachedRow(0)])
    return importProgress(1)
  })
  const { result, auth } = await unlocked({ run })
  await act(async () => {
    const task = result.current.startImport()
    await auth.disconnect(false)
    release()
    await task
  })
  expect(result.current.restored).toBeNull()
  expect(result.current.importing).toBe(false)
  expect(result.current.notice).toBe('')
  auth.dispose()
})
it('cancel keeps saved messages and reports the final state', async () => {
  const cancel = vi.fn(async () => {})
  const { result, auth, view } = await unlocked({ cancel }, 2)
  vi.mocked(view.summary).mockResolvedValue(
    cacheSummary(2, { state: 'cancelled', reason: 'user', stop: 'open' }),
  )
  await act(() => result.current.cancelImport())
  expect(cancel).toHaveBeenCalledTimes(1)
  expect(result.current.restored?.coverage?.state).toBe('cancelled')
  expect(result.current.restored?.messages).toHaveLength(2)
  auth.dispose()
})
it('prepares import controls after new consent without starting', async () => {
  const { result, auth } = await setup()
  const view = admit(0)
  await act(() => result.current.perform('enable'))
  await waitFor(() => expect(result.current.restored?.complete).toBe(true))
  expect(view.run).not.toHaveBeenCalled()
  auth.dispose()
})

it('disconnects after deletion even when the running import fails first', async () => {
  const run = vi.fn<View['run']>(
    ({ signal }) =>
      new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(new CacheError('stale'))),
      ),
  )
  const clear = vi.fn(
    () => new Promise<void>((resolve) => setTimeout(resolve, 5)),
  )
  const { result, auth } = await unlocked({ run, clear }, 2)
  act(() => void result.current.startImport())
  await act(() => result.current.perform('disconnect-delete'))
  expect(clear).toHaveBeenCalledTimes(1)
  expect(auth.getSnapshot().status).not.toBe('connected')
  expect(result.current.importing).toBe(false)
  auth.dispose()
})
it('pauses when the browser goes offline and refuses to start offline', async () => {
  const run = vi.fn<View['run']>(
    ({ signal }) =>
      new Promise((resolve) =>
        signal.addEventListener('abort', () =>
          resolve(importProgress(0, { state: 'paused', reason: 'user' })),
        ),
      ),
  )
  const { result, auth } = await unlocked({ run })
  await act(async () => {
    const task = result.current.startImport()
    window.dispatchEvent(new Event('offline'))
    await task
  })
  expect(result.current.notice).toContain('requests paused')
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  await act(() => result.current.startImport())
  expect(run).toHaveBeenCalledTimes(1)
  expect(result.current.notice).toContain('offline')
  auth.dispose()
})
it('loads rows another tab saved before this import finished', async () => {
  const run = vi.fn<View['run']>(async () =>
    importProgress(3, { state: 'completed', stop: 'exhausted' }),
  )
  const { result, auth, view } = await unlocked({ run })
  const other = fakeCache(3)
  vi.mocked(view.read).mockImplementation(other.read)
  vi.mocked(view.summary).mockImplementation(other.summary)
  await act(() => result.current.startImport())
  expect(result.current.restored?.messages).toHaveLength(3)
  auth.dispose()
})

it('clears visible mail when restoration finds the cache was replaced', async () => {
  const { result, auth, clear } = await setup()
  admit(3, { read: vi.fn().mockRejectedValue(new CacheError('stale')) })
  await act(() => result.current.perform('restore'))
  await waitFor(() => expect(result.current.status).toBeNull())
  expect(clear).toHaveBeenCalledTimes(1)
  auth.dispose()
})

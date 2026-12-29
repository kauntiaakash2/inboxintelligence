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
import { fakeCache } from './cacheFixtures'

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

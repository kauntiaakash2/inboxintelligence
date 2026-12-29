import { act, renderHook } from '@testing-library/react'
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

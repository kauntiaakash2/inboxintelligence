import type { GmailAuthorization } from '../services/gmailAuthorization'
import { GmailIdentity, IdentityError } from '../services/gmailIdentity'
import { synchronize, type SyncOptions } from './historicalSync'
import { refreshHistory } from './refreshHistory'
import type { CorrectionChange } from '../domain/corrections'
import { MailCache } from './mailCache/repository'

export class EnrollmentError extends Error {
  constructor(readonly code: 'absent' | 'existing' | 'expired' | 'cleanup') {
    super(code)
  }
}

// This composition root never hands out the cache, enrollment
// intent, verifier callbacks, partition digest or a caller-set continuity bit.
export class GmailCacheBridge {
  #active?: AbortController
  #retryAt = 0
  constructor(private readonly authorization: GmailAuthorization) {}
  close() {
    this.#active?.abort()
  }
  async connect(
    action: 'restore' | 'enable' | 'replace',
    signal: AbortSignal,
    limit = 100,
  ) {
    const { read, summary, close } = await this.#admit(action, signal, limit)
    return Object.freeze({ read, summary, close })
  }
  async importSession(
    action: 'restore' | 'enable' | 'replace',
    signal: AbortSignal,
    limit = 100,
  ) {
    const { run, cancel, summary, close } = await this.#admit(
      action,
      signal,
      limit,
    )
    return Object.freeze({ run, cancel, summary, close })
  }
  workspace(
    action: 'restore' | 'enable',
    signal: AbortSignal,
    limit = 100,
    invalidate = () => {},
  ) {
    return this.#admit(action, signal, limit, invalidate)
  }
  static async maintain(action: 'clear-all' | 'expire') {
    const cache = await MailCache.create(() => null, Date.now, undefined, false)
    try {
      if (action === 'clear-all') await cache.clearAll(action)
      else await cache.purgeExpired()
    } finally {
      cache.close()
    }
  }
  async #admit(
    action: 'restore' | 'enable' | 'replace',
    signal: AbortSignal,
    limit = 100,
    invalidate?: () => void,
  ) {
    this.close()
    const controller = new AbortController()
    this.#active = controller
    const lifetime = AbortSignal.any([signal, controller.signal])
    if (Date.now() < this.#retryAt) throw new IdentityError('rate_limited')
    const identity = new GmailIdentity(
      this.authorization,
      lifetime,
      fetch,
      15000,
      (until) => {
        this.#retryAt = until
      },
    )
    if (!identity.current()) throw new IdentityError('unauthorized')
    const unsubscribe = this.authorization.subscribe(() => {
      if (!identity.current()) controller.abort()
    })
    let cache: MailCache | undefined
    lifetime.addEventListener(
      'abort',
      () => {
        unsubscribe()
        cache?.close()
      },
      { once: true },
    )
    let email: string | undefined
    try {
      const verify = identity.verify.bind(identity)
      let removing = false
      let cancelling = false
      cache = await MailCache.create(
        () =>
          email && identity.current()
            ? { email, signal: lifetime, continuity: false, verify }
            : null,
        Date.now,
        () => {
          if (invalidate && !removing && !cancelling && !lifetime.aborted) {
            controller.abort()
            invalidate()
          }
        },
        !invalidate,
      )
      if (!identity.current()) throw new IdentityError('cancelled')
      const intent = await cache.prepare(async () => {
        email = await identity.profile()
      })
      if (invalidate) {
        const state = await cache.enrollment(intent)
        if (state === 'expired') {
          removing = true
          try {
            await cache.purgeExpired()
          } catch {
            throw new EnrollmentError('cleanup')
          }
          throw new EnrollmentError('expired')
        }
        if (state === 'absent' && action === 'restore')
          throw new EnrollmentError('absent')
        if (state === 'existing' && action === 'enable')
          throw new EnrollmentError('existing')
      }
      const handle =
        action === 'restore'
          ? await cache.open(intent)
          : await cache.enable(intent, action, limit)
      if (!identity.current()) throw new IdentityError('cancelled')
      const store = cache
      let cancellation = new AbortController()
      return Object.freeze({
        status: () => store.status(handle),
        renew: async () => {
          await store.renew(handle, 'renew')
          return store.status(handle)
        },
        clear: async () => {
          removing = true
          try {
            await store.clearCurrent(handle)
          } finally {
            controller.abort()
          }
        },
        run: (options: SyncOptions) =>
          synchronize(
            store,
            handle,
            {
              authorization: this.authorization,
              signal: AbortSignal.any([lifetime, cancellation.signal]),
            },
            options,
          ),
        refresh: (options: { signal: AbortSignal; recheck?: boolean }) =>
          refreshHistory(
            store,
            handle,
            { authorization: this.authorization, signal: lifetime },
            options,
          ),
        cancel: async () => {
          cancellation.abort()
          cancellation = new AbortController()
          // Other tabs must verify again. This one made the change.
          cancelling = true
          try {
            await store.cancel(handle)
          } finally {
            cancelling = false
          }
        },
        corrections: () => store.corrections(handle),
        correct: (change: CorrectionChange | 'reset') =>
          store.correct(handle, change),
        summary: () => store.summary(handle),
        read: (take?: number, before?: { internalMs: number; id: string }) =>
          store.read(handle, take, before),
        close: () => controller.abort(),
      })
    } catch (error) {
      controller.abort()
      cache?.close()
      throw error
    }
  }
}

import type { GmailAuthorization } from '../services/gmailAuthorization'
import { GmailIdentity, IdentityError } from '../services/gmailIdentity'
import { MailCache } from './mailCache/repository'

// This isolated composition root never hands out the cache, enrollment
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
      cache = await MailCache.create(() =>
        email && identity.current()
          ? { email, signal: lifetime, continuity: false, verify }
          : null,
      )
      if (!identity.current()) throw new IdentityError('cancelled')
      const intent = await cache.prepare(async () => {
        email = await identity.profile()
      })
      const handle =
        action === 'restore'
          ? await cache.open(intent)
          : await cache.enable(intent, action, limit)
      if (!identity.current()) throw new IdentityError('cancelled')
      const store = cache
      return Object.freeze({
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

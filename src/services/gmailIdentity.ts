import type { GmailAuthorization } from './gmailAuthorization'
import {
  address,
  exact,
  id,
  sized,
  time,
} from '../repositories/mailCache/contracts'

type IdentityCode =
  | 'unauthorized'
  | 'cancelled'
  | 'timeout'
  | 'network'
  | 'forbidden'
  | 'rate_limited'
  | 'unavailable'
  | 'malformed'
  | 'oversized'
  | 'mismatch'
  | 'missing'
export class IdentityError extends Error {
  constructor(readonly code: IdentityCode) {
    super(code)
  }
}
const limit = 4096
async function bounded(
  response: Response,
  signal: AbortSignal,
): Promise<unknown> {
  if (!response.body) throw new IdentityError('malformed')
  const reader = response.body.getReader()
  const bytes = new Uint8Array(limit)
  const cancel = () => {
    void reader.cancel().catch(() => {})
  }
  signal.addEventListener('abort', cancel, { once: true })
  let offset = 0
  try {
    if (Number(response.headers.get('content-length')) > limit)
      throw new IdentityError('oversized')
    for (;;) {
      const { done, value } = await reader.read()
      signal.throwIfAborted()
      if (done) break
      if (value.length > limit - offset) throw new IdentityError('oversized')
      bytes.set(value, offset)
      offset += value.length
    }
    try {
      return JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(
          bytes.subarray(0, offset),
        ),
      )
    } catch {
      throw new IdentityError('malformed')
    }
  } finally {
    signal.removeEventListener('abort', cancel)
    cancel()
    reader.releaseLock()
  }
}
type Reference = { id: string; internalMs: number }
export class GmailIdentity {
  readonly #version: number
  constructor(
    private auth: GmailAuthorization,
    readonly signal: AbortSignal,
    private send: typeof fetch = fetch,
    private timeout = 15000,
    private deferUntil: (time: number) => void = () => {},
  ) {
    this.#version = auth.getSnapshot().version
  }
  #token() {
    if (this.signal.aborted) throw new IdentityError('cancelled')
    const current = this.auth.getSnapshot()
    if (current.status !== 'connected' || current.version !== this.#version)
      throw new IdentityError('unauthorized')
    try {
      return this.auth.getToken()
    } catch {
      throw new IdentityError('unauthorized')
    }
  }
  current() {
    try {
      this.#token()
      return true
    } catch {
      return false
    }
  }
  async #get(path: string, optional = false) {
    const token = this.#token()
    const deadline = AbortSignal.timeout(this.timeout)
    const signal = AbortSignal.any([this.signal, deadline])
    try {
      const send = this.send
      const response = await send(
        'https://gmail.googleapis.com/gmail/v1/users/me/' + path,
        {
          method: 'GET',
          headers: { Authorization: 'Bearer ' + token },
          credentials: 'omit',
          redirect: 'error',
          cache: 'no-store',
          referrerPolicy: 'no-referrer',
          signal,
        },
      )
      this.#token()
      signal.throwIfAborted()
      if (!response.ok) {
        void response.body?.cancel().catch(() => {})
        if (response.status === 401) {
          this.auth.invalidate()
          throw new IdentityError('unauthorized')
        }
        if (response.status === 404 && optional) return undefined
        if (response.status === 403) throw new IdentityError('forbidden')
        if (response.status === 429) {
          const header = response.headers.get('Retry-After')?.trim()
          const now = Date.now()
          const until =
            header && /^\d+$/.test(header)
              ? now + Number(header) * 1000
              : Date.parse(header ?? '')
          this.deferUntil(
            Number.isFinite(until) ? Math.max(now + 1000, until) : now + 1000,
          )
          throw new IdentityError('rate_limited')
        }
        throw new IdentityError('unavailable')
      }
      const value = await bounded(response, signal)
      this.#token()
      signal.throwIfAborted()
      return value
    } catch (e) {
      if (e instanceof IdentityError) throw e
      if (this.signal.aborted) throw new IdentityError('cancelled')
      if (deadline.aborted) throw new IdentityError('timeout')
      throw new IdentityError('network')
    }
  }
  async profile() {
    const value = await this.#get('profile?fields=emailAddress')
    try {
      exact(value, 'emailAddress')
      const email = value.emailAddress
      if (sized(email, 320) && address(email)) return email
    } catch {
      /* Never propagate provider values or validation details. */
    }
    throw new IdentityError('malformed')
  }
  async verify(refs: readonly Reference[], recheck?: () => Promise<void>) {
    for (const ref of refs.slice(0, 3)) {
      if (!id(ref.id) || !time(ref.internalMs))
        throw new IdentityError('malformed')
      await recheck?.()
      const value = await this.#get(
        'messages/' + ref.id + '?format=METADATA&fields=id,internalDate',
        true,
      )
      if (value === undefined) continue
      try {
        exact(value, 'id internalDate')
      } catch {
        throw new IdentityError('malformed')
      }
      if (
        !id(value.id) ||
        typeof value.internalDate !== 'string' ||
        !/^\d{1,16}$/.test(value.internalDate) ||
        !time(Number(value.internalDate))
      )
        throw new IdentityError('malformed')
      if (value.id !== ref.id || Number(value.internalDate) !== ref.internalMs)
        throw new IdentityError('mismatch')
      return
    }
    throw new IdentityError('missing')
  }
}

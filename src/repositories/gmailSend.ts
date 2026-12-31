import type { SendResult, SendTransport } from '../features/compose/sendAttempt'
import { boundedJson } from '../services/boundedJson'
import {
  isRecord,
  type GmailAuthorization,
} from '../services/gmailAuthorization'
import { id } from './mailCache/contracts'

function base64url(text: string) {
  let binary = ''
  for (const byte of new TextEncoder().encode(text))
    binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/**
 * The only code that writes to Gmail. One call makes at most one POST and is
 * never retried here: Gmail has no way to recognise a repeated message. Any
 * answer that does not clearly say yes or no is 'unknown'.
 */
export class GmailSendTransport implements SendTransport {
  readonly #version: number
  constructor(
    private readonly authorization: Pick<
      GmailAuthorization,
      'getSnapshot' | 'getToken' | 'invalidate'
    >,
    private readonly fetcher: typeof fetch = (...input) => fetch(...input),
    private readonly timeout = 30000,
  ) {
    this.#version = authorization.getSnapshot().version
  }
  #current() {
    const { status, version } = this.authorization.getSnapshot()
    return status === 'connected' && version === this.#version
  }
  async send(mime: string, threadId?: string): Promise<SendResult> {
    let token: string
    try {
      if (!this.#current()) return 'unauthorized'
      token = this.authorization.getToken()
    } catch {
      return 'unauthorized'
    }
    const signal = AbortSignal.timeout(this.timeout)
    try {
      const response = await this.fetcher(
        'https://gmail.googleapis.com/gmail/v1/users/me/messages/send?fields=id',
        {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            raw: base64url(mime),
            ...(threadId ? { threadId } : {}),
          }),
          credentials: 'omit',
          cache: 'no-store',
          redirect: 'error',
          referrerPolicy: 'no-referrer',
          signal,
        },
      )
      if (response.ok) {
        const value = await boundedJson(
          response,
          signal,
          4096,
          (code) => new Error(code),
        )
        return isRecord(value) && id(value.id) ? 'confirmed' : 'unknown'
      }
      void response.body?.cancel().catch(() => {})
      const { status } = response
      if (status === 401) {
        if (this.#current()) this.authorization.invalidate()
        return 'unauthorized'
      }
      if (status === 429) return 'limited'
      return status >= 400 && status < 500 && status !== 408
        ? 'rejected'
        : 'unknown'
    } catch {
      return 'unknown'
    }
  }
}

import {
  type GmailAuthorization,
  isRecord,
} from '../services/gmailAuthorization'
import { GmailError } from '../services/gmailErrors'
import { boundedJson } from '../services/boundedJson'
import { normalizeGmailMetadata, projectMetadata } from './gmailMetadata'
import { historyId, id, sized } from './mailCache/contracts'
import { parseHistory, type HistoryPage } from './gmailHistory'

export interface RequestOptions {
  authorization: Pick<
    GmailAuthorization,
    'getSnapshot' | 'getToken' | 'invalidate'
  >
  signal: AbortSignal
  fetch?: typeof fetch
  timeout?: number
}
export type DiscoveryPage = {
  ids: string[]
  next: string | null
  exhausted: boolean
}

// The caller owns scheduling. Returning null never authorizes an immediate retry.
export function retryDelay(
  error: GmailError,
  attempts: number,
  jitter = Math.random(),
) {
  if (
    !error.transient ||
    attempts < 1 ||
    attempts >= 3 ||
    error.retryAfterMs > 30000
  )
    return null
  return Math.max(1000 * 2 ** (attempts - 1) + 250 * jitter, error.retryAfterMs)
}

export function validToken(token: unknown): token is string {
  return (
    sized(token, 4096) &&
    !/[\p{Cc}]/u.test(token) &&
    new TextDecoder().decode(new TextEncoder().encode(token)) === token
  )
}
function parsePage(
  raw: unknown,
  size: number,
  previous?: string,
): DiscoveryPage {
  if (
    !isRecord(raw) ||
    Object.keys(raw).some((k) => !['messages', 'nextPageToken'].includes(k))
  )
    throw new GmailError('malformed')
  const { messages = [], nextPageToken } = raw
  if (
    !Array.isArray(messages) ||
    messages.length > size ||
    (nextPageToken !== undefined && !validToken(nextPageToken))
  )
    throw new GmailError('malformed')
  if (previous !== undefined && previous === nextPageToken)
    throw new GmailError('repeated_cursor')
  const ids = messages.map((item) => {
    if (!isRecord(item) || Object.keys(item).length !== 1 || !id(item.id))
      throw new GmailError('malformed')
    return item.id
  })
  return {
    ids,
    next: nextPageToken ?? null,
    exhausted: nextPageToken === undefined,
  }
}
export function retryAfter(value: string | null, now = Date.now()) {
  const raw = value?.trim()
  if (!raw) return 0
  if (/^\d+$/.test(raw))
    return Math.min(Number.MAX_SAFE_INTEGER, Number(raw) * 1000)
  if (!/^[A-Za-z]{3}, /.test(raw)) return 0
  const date = Date.parse(raw)
  return Number.isFinite(date) ? Math.max(0, date - now) : 0
}
async function providerError(
  response: Response,
  signal: AbortSignal,
  hasCursor: boolean,
) {
  const status = response.status
  const wait = retryAfter(response.headers.get('Retry-After'))
  if (status === 403 || (status === 400 && hasCursor)) {
    let body: unknown
    try {
      body = await boundedJson(
        response,
        signal,
        8192,
        (code) => new GmailError(code),
      )
    } catch {
      // A denied request never becomes retryable from an unreadable error body.
      if (status === 403) return new GmailError('forbidden', wait)
      signal.throwIfAborted()
    }
    const reasons =
      isRecord(body) && isRecord(body.error) ? body.error.errors : null
    if (Array.isArray(reasons) && reasons.length) {
      if (
        status === 403 &&
        reasons.every((r) => isRecord(r) && r.reason === 'dailyLimitExceeded')
      )
        return new GmailError('forbidden', wait, false, true)
      if (
        status === 403 &&
        reasons.every(
          (r) =>
            isRecord(r) &&
            (r.reason === 'rateLimitExceeded' ||
              r.reason === 'userRateLimitExceeded'),
        )
      )
        return new GmailError('rate_limited', wait, true)
      if (
        status === 400 &&
        reasons.every(
          (r) =>
            isRecord(r) &&
            (r.reason === 'invalidPageToken' ||
              (r.reason === 'invalid' && r.location === 'pageToken')),
        )
      )
        return new GmailError('invalid_cursor')
    }
    return new GmailError(status === 403 ? 'forbidden' : 'malformed', wait)
  }
  void response.body?.cancel().catch(() => {})
  if (status === 401) return new GmailError('unauthorized')
  if (status === 404) return new GmailError('missing')
  if (status === 429) return new GmailError('rate_limited', wait, true)
  return new GmailError('unavailable', wait, status >= 500)
}

// One invocation makes at most one GET. Retry ownership stays with the
// session repository or a coordinator that reserves every attempt.
export class GmailRequests {
  readonly #version: number
  #lists = 0
  #gets = 0
  constructor(private options: RequestOptions) {
    this.#version = options.authorization.getSnapshot().version
  }
  get attempts() {
    return { list: this.#lists, metadata: this.#gets }
  }
  #token() {
    const { signal, authorization } = this.options
    if (signal.aborted) throw new GmailError('cancelled')
    const state = authorization.getSnapshot()
    if (state.status !== 'connected' || state.version !== this.#version)
      throw new GmailError('unauthorized')
    try {
      return authorization.getToken()
    } catch {
      throw new GmailError('unauthorized')
    }
  }
  check() {
    this.#token()
  }
  async #request(
    params: URLSearchParams,
    path: string,
    limit: number,
    count?: 'list' | 'metadata',
  ) {
    const token = this.#token()
    const timeout = AbortSignal.timeout(this.options.timeout ?? 15000)
    const signal = AbortSignal.any([this.options.signal, timeout])
    const send = this.options.fetch ?? fetch
    try {
      if (count === 'metadata') this.#gets++
      if (count === 'list') this.#lists++
      const response = await send(
        'https://gmail.googleapis.com/gmail/v1/users/me/' + path + '?' + params,
        {
          method: 'GET',
          headers: { Authorization: 'Bearer ' + token },
          credentials: 'omit',
          cache: 'no-store',
          redirect: 'error',
          referrerPolicy: 'no-referrer',
          signal,
        },
      )
      this.check()
      signal.throwIfAborted()
      if (response.redirected || response.type === 'opaqueredirect')
        throw new GmailError('unavailable')
      if (!response.ok) {
        const error = await providerError(
          response,
          signal,
          params.has('pageToken'),
        )
        this.check()
        if (error.code === 'forbidden') throw error
        signal.throwIfAborted()
        if (error.code === 'unauthorized')
          this.options.authorization.invalidate()
        throw error
      }
      const raw = await boundedJson(
        response,
        signal,
        limit,
        (code) => new GmailError(code),
      )
      this.check()
      signal.throwIfAborted()
      return raw
    } catch (e) {
      if (e instanceof GmailError && e.code === 'unauthorized') throw e
      this.check()
      if (e instanceof GmailError && e.code === 'forbidden') throw e
      if (timeout.aborted) throw new GmailError('timeout', 0, true)
      if (e instanceof GmailError) throw e
      throw new GmailError('network', 0, true)
    }
  }
  async listPage(size: number, cursor?: string) {
    if (
      !Number.isInteger(size) ||
      size < 1 ||
      size > 100 ||
      (cursor !== undefined && !validToken(cursor))
    )
      throw new GmailError('malformed')
    const params = new URLSearchParams({
      maxResults: String(size),
      includeSpamTrash: 'false',
      fields: 'messages/id,nextPageToken',
    })
    if (cursor !== undefined) params.set('pageToken', cursor)
    const raw = await this.#request(params, 'messages', 65536, 'list')
    this.check()
    const result = parsePage(raw, size, cursor)
    this.check()
    return result
  }
  /** Details, never bodies, of every message in one message's thread. */
  async thread(message: string): Promise<unknown[]> {
    if (!id(message)) throw new GmailError('malformed')
    const found = await this.#request(
      new URLSearchParams({ format: 'MINIMAL', fields: 'id,threadId' }),
      'messages/' + message,
      4096,
    )
    if (!isRecord(found) || found.id !== message || !id(found.threadId))
      throw new GmailError('malformed')
    const params = new URLSearchParams({
      format: 'METADATA',
      fields: 'id,messages(id,internalDate,labelIds,payload/headers)',
    })
    for (const header of ['From', 'Subject'])
      params.append('metadataHeaders', header)
    const raw = await this.#request(
      params,
      'threads/' + found.threadId,
      4194304,
    )
    if (
      !isRecord(raw) ||
      raw.id !== found.threadId ||
      !Array.isArray(raw.messages) ||
      raw.messages.length > 5000
    )
      throw new GmailError('malformed')
    this.check()
    return raw.messages
  }
  /** The mailbox's current change marker. */
  async position() {
    const params = new URLSearchParams({ fields: 'historyId' })
    const raw = await this.#request(params, 'profile', 4096)
    if (
      !isRecord(raw) ||
      Object.keys(raw).length !== 1 ||
      !historyId(raw.historyId)
    )
      throw new GmailError('malformed')
    return raw.historyId
  }
  /** Changes after a marker. A 404 means Gmail no longer keeps that far back. */
  async historyPage(start: string, cursor?: string): Promise<HistoryPage> {
    if (!historyId(start) || (cursor !== undefined && !validToken(cursor)))
      throw new GmailError('malformed')
    const params = new URLSearchParams({
      startHistoryId: start,
      maxResults: '100',
      fields:
        'historyId,nextPageToken,history(id,messagesAdded/message/id,messagesDeleted/message/id,labelsAdded/message/id,labelsRemoved(message/id,labelIds))',
    })
    if (cursor !== undefined) params.set('pageToken', cursor)
    const page = parseHistory(
      await this.#request(params, 'history', 1048576),
      validToken,
    )
    if (page.next !== null && page.next === cursor)
      throw new GmailError('repeated_cursor')
    this.check()
    return page
  }
  async #metadata(message: string, session: boolean) {
    if (!id(message)) throw new GmailError('malformed')
    const params = new URLSearchParams({
      format: 'METADATA',
      fields: 'id,internalDate,labelIds,payload/headers',
    })
    for (const header of session
      ? ['From', 'Subject', 'Date']
      : ['From', 'Subject'])
      params.append('metadataHeaders', header)
    const raw = await this.#request(
      params,
      'messages/' + message,
      262144,
      'metadata',
    )
    this.check()
    const result = normalizeGmailMetadata(raw, message)
    this.check()
    return result
  }
  sessionMetadata(message: string) {
    return this.#metadata(message, true)
  }
  async metadata(message: string) {
    const result = projectMetadata(await this.#metadata(message, false))
    this.check()
    return result
  }
}

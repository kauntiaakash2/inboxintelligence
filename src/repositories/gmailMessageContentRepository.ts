import type {
  MessageContent,
  MessageContentRepository,
} from '../domain/messageContent'
import { ReaderError } from '../features/reader/readerErrors'
import { parseGmailContent } from '../features/reader/parseGmailContent'
import { ReaderInstrumentation } from '../services/readerInstrumentation'
import { abortableDelay } from './gmailEmailRepository'
import {
  emptyReaderStructure,
  responseSizeBucket,
  type ReaderStructure,
} from '../features/reader/readerStructure'
export const MAX_READER_RESPONSE_BYTES = 8 * 1024 * 1024
interface Options {
  token: () => string
  unauthorized: () => void
  instrumentation: ReaderInstrumentation
  fetch?: typeof fetch
  sleep?: typeof abortableDelay
  now?: () => number
  onStructure?: (structure: ReaderStructure) => void
  shouldCollectStructure?: () => boolean
}
async function boundedJson(
  response: Response,
  signal: AbortSignal,
): Promise<{ raw: unknown; bytes: number }> {
  const length = response.headers.get('Content-Length')
  if (length && Number(length) > MAX_READER_RESPONSE_BYTES) {
    await response.body?.cancel()
    throw new ReaderError('oversized')
  }
  if (!response.body) throw new ReaderError('malformed')
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  const abort = () => {
    void reader.cancel().catch(() => {})
  }
  signal.throwIfAborted()
  signal.addEventListener('abort', abort, { once: true })
  try {
    for (;;) {
      const { done, value } = await reader.read()
      signal.throwIfAborted()
      if (done) break
      size += value.byteLength
      if (size > MAX_READER_RESPONSE_BYTES) throw new ReaderError('oversized')
      chunks.push(value)
    }
    const bytes = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.byteLength
    }
    try {
      const raw = JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(bytes),
      ) as unknown
      return { raw, bytes: size }
    } catch {
      throw new ReaderError('malformed')
    }
  } finally {
    signal.removeEventListener('abort', abort)
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
export class GmailMessageContentRepository implements MessageContentRepository {
  constructor(private readonly options: Options) {}
  async getContent(id: string, signal: AbortSignal): Promise<MessageContent> {
    const track = this.options.instrumentation.begin()
    const now = this.options.now ?? (() => performance.now())
    const started = now()
    let httpStatus = 0
    let responseBytes = -1
    try {
      signal.throwIfAborted()
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw new ReaderError('malformed')
      // Omit snippets, raw RFC822 data and unrelated provider fields. Parts may still include inline file bytes.
      const parameters = new URLSearchParams({
        format: 'full',
        fields: 'id,threadId,payload',
      })
      const url = `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(id)}?${parameters}`
      for (let attempt = 0; attempt < 3; attempt++) {
        signal.throwIfAborted()
        let token: string
        try {
          token = this.options.token()
        } catch {
          throw new ReaderError('unauthorized')
        }
        const attemptSignal = AbortSignal.any([
          signal,
          AbortSignal.timeout(15000),
        ])
        let response: Response
        try {
          track({ name: 'attempt' })
          if (attempt) track({ name: 'retry' })
          response = await (this.options.fetch ?? fetch)(url, {
            method: 'GET',
            headers: { Authorization: `Bearer ${token}` },
            credentials: 'omit',
            cache: 'no-store',
            redirect: 'error',
            referrerPolicy: 'no-referrer',
            signal: attemptSignal,
          })
          httpStatus = response.status
        } catch {
          signal.throwIfAborted()
          if (attempt === 2) throw new ReaderError('network')
          await (this.options.sleep ?? abortableDelay)(
            1000 * 2 ** attempt,
            signal,
          )
          continue
        }
        signal.throwIfAborted()
        if (response.status === 401) {
          await response.body?.cancel()
          this.options.unauthorized()
          throw new ReaderError('unauthorized')
        }
        if (response.status === 403 || response.status === 404) {
          await response.body?.cancel()
          throw new ReaderError(
            response.status === 403 ? 'forbidden' : 'not_found',
          )
        }
        if (response.status === 429 || response.status >= 500) {
          const retryAfter = response.headers.get('Retry-After')
          const seconds = retryAfter ? Number(retryAfter) : NaN
          const requested = Number.isFinite(seconds)
            ? seconds * 1000
            : retryAfter
              ? Date.parse(retryAfter) - Date.now()
              : 0
          await response.body?.cancel()
          if (attempt === 2 || requested > 30000)
            throw new ReaderError(
              response.status === 429 || requested > 30000
                ? 'rate_limited'
                : 'unavailable',
            )
          await (this.options.sleep ?? abortableDelay)(
            Math.max(1000 * 2 ** attempt, requested || 0),
            signal,
          )
          continue
        }
        if (!response.ok) {
          await response.body?.cancel()
          throw new ReaderError('unavailable')
        }
        let result: { raw: unknown; bytes: number }
        try {
          result = await boundedJson(response, attemptSignal)
          responseBytes = result.bytes
        } catch (error) {
          signal.throwIfAborted()
          if (error instanceof ReaderError) throw error
          throw new ReaderError('network')
        }
        signal.throwIfAborted()
        try {
          this.options.token()
        } catch {
          throw new ReaderError('unauthorized')
        }
        const reportStructure =
          this.options.onStructure &&
          (this.options.shouldCollectStructure?.() ?? true)
            ? (structure: ReaderStructure) => {
                if (!signal.aborted)
                  this.options.onStructure?.(
                    Object.freeze({
                      ...structure,
                      httpStatus,
                      responseSize: responseSizeBucket(responseBytes),
                    }),
                  )
              }
            : undefined
        const content = parseGmailContent(result.raw, id, reportStructure)
        signal.throwIfAborted()
        track({ name: 'success', durationMs: Math.max(0, now() - started) })
        if (content.status === 'unsupported' || content.status === 'partial')
          track({ name: 'unsupported' })
        return content
      }
      throw new ReaderError('unavailable')
    } catch (error) {
      if (
        !signal.aborted &&
        this.options.onStructure &&
        (this.options.shouldCollectStructure?.() ?? true)
      ) {
        const safeCode = error instanceof ReaderError ? error.code : 'network'
        this.options.onStructure?.(
          Object.freeze({
            ...emptyReaderStructure(),
            httpStatus,
            responseSize: responseSizeBucket(responseBytes),
            failure: safeCode,
          }),
        )
      }
      track({
        name: signal.aborted ? 'cancelled' : 'failure',
        durationMs: Math.max(0, now() - started),
      })
      if (signal.aborted) throw signal.reason
      throw error instanceof ReaderError ? error : new ReaderError('network')
    }
  }
}

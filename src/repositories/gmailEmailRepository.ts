import type { EmailMessage, EmailRepository } from '../domain/models'
import { GmailError } from '../services/gmailErrors'
import { GmailRequests, retryDelay, type RequestOptions } from './gmailRequests'
export interface GmailCoverage {
  discovered: number
  loaded: number
  failed: number
  hasMore: boolean
  excludesSpamTrash: true
}
export interface GmailRequestDiagnostics {
  requestAttempts: number
  listAttempts: number
  metadataAttempts: number
  retries: number
}
export interface GmailProgress {
  phase: 'discovery' | 'metadata'
  completed: number
  total: number
}
interface GmailRepositoryOptions extends RequestOptions {
  progress?: (progress: GmailProgress) => void
  sleep?: (milliseconds: number, signal: AbortSignal) => Promise<void>
}
export function abortableDelay(
  milliseconds: number,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const abort = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort)
      resolve()
    }, milliseconds)
    signal.addEventListener('abort', abort, { once: true })
  })
}
export class GmailEmailRepository implements EmailRepository {
  coverage: GmailCoverage = {
    discovered: 0,
    loaded: 0,
    failed: 0,
    hasMore: false,
    excludesSpamTrash: true,
  }
  diagnostics: GmailRequestDiagnostics = {
    requestAttempts: 0,
    listAttempts: 0,
    metadataAttempts: 0,
    retries: 0,
  }
  private requests: GmailRequests
  constructor(private readonly options: GmailRepositoryOptions) {
    this.requests = new GmailRequests(options)
  }
  private async round<T>(operation: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      this.requests.check()
      try {
        // Dispatch runs synchronously before the first network await.
        const before = this.requests.attempts
        const pending = operation()
        const after = this.requests.attempts
        if (after.list > before.list || after.metadata > before.metadata) {
          this.diagnostics.requestAttempts++
          if (after.list > before.list) this.diagnostics.listAttempts++
          else this.diagnostics.metadataAttempts++
          if (attempt) this.diagnostics.retries++
        }
        const result = await pending
        this.requests.check()
        return result
      } catch (error) {
        if (!(error instanceof GmailError) || !error.transient) throw error
        if (error.retryAfterMs > 30000)
          throw new GmailError('rate_limited', error.retryAfterMs)
        const delay = retryDelay(error, attempt + 1)
        if (delay === null) throw error
        this.requests.check()
        await (this.options.sleep ?? abortableDelay)(delay, this.options.signal)
      }
    }
  }
  async list(): Promise<EmailMessage[]> {
    this.diagnostics = {
      requestAttempts: 0,
      listAttempts: 0,
      metadataAttempts: 0,
      retries: 0,
    }
    this.coverage = {
      discovered: 0,
      loaded: 0,
      failed: 0,
      hasMore: false,
      excludesSpamTrash: true,
    }
    const ids: string[] = []
    const seen = new Set<string>()
    const pages = new Set<string>()
    let next: string | undefined
    do {
      this.options.progress?.({
        phase: 'discovery',
        completed: ids.length,
        total: 100,
      })
      const page = await this.round(() =>
        this.requests.listPage(100 - ids.length, next),
      )
      for (const message of page.ids) {
        if (!seen.has(message) && ids.length < 100) {
          seen.add(message)
          ids.push(message)
        }
      }
      next = page.next ?? undefined
      this.coverage.hasMore = Boolean(next)
      if (next && pages.has(next)) throw new GmailError('repeated_cursor')
      if (next) pages.add(next)
      if (pages.size > 100) throw new GmailError('malformed')
    } while (next && ids.length < 100)
    this.coverage.discovered = ids.length
    const messages: EmailMessage[] = []
    let cursor = 0
    let completed = 0
    const worker = async () => {
      while (cursor < ids.length) {
        this.options.signal.throwIfAborted()
        const id = ids[cursor++]!
        try {
          messages.push(
            await this.round(() => this.requests.sessionMetadata(id)),
          )
        } catch (error) {
          this.options.signal.throwIfAborted()
          if (
            !(error instanceof GmailError) ||
            !['malformed', 'missing', 'oversized', 'unavailable'].includes(
              error.code,
            )
          )
            throw error
          this.coverage.failed++
        }
        completed++
        this.options.progress?.({
          phase: 'metadata',
          completed,
          total: ids.length,
        })
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, ids.length) }, worker))
    this.options.signal.throwIfAborted()
    this.requests.check()
    this.coverage.loaded = messages.length
    if (ids.length && !messages.length) throw new GmailError('malformed')
    return messages.sort(
      (a, b) =>
        b.receivedAt.localeCompare(a.receivedAt) || a.id.localeCompare(b.id),
    )
  }
}

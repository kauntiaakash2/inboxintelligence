import { buildMime, type Review } from './draft'

/** Only 'unknown' may have gone out. The refusals mean nothing was sent. */
export type SendResult =
  'confirmed' | 'rejected' | 'unauthorized' | 'limited' | 'unknown'
export interface SendTransport {
  send(mime: string, threadId?: string): Promise<SendResult>
}
/** Stands in for Gmail. It contacts nothing and keeps nothing. */
export class SimulatedTransport implements SendTransport {
  constructor(
    private readonly result: SendResult,
    private readonly delayMs = 400,
  ) {}
  async send(mime: string): Promise<SendResult> {
    void mime
    await new Promise((resolve) => setTimeout(resolve, this.delayMs))
    return this.result
  }
}

/**
 * One reviewed message. A lost answer is 'unknown', because the message may
 * have gone out, so trying again needs the person to say they checked. A later
 * refusal does not settle what happened to the earlier attempt.
 */
export class SendAttempt {
  #state: 'ready' | 'sending' | SendResult = 'ready'
  #unsure = false
  constructor(
    private readonly review: Review,
    private readonly transport: () => SendTransport,
  ) {}
  get state() {
    return this.#state
  }
  async send(options: { checkedSentMail?: true } = {}) {
    if (this.#state === 'sending' || this.#state === 'confirmed')
      return this.#state
    if (this.#state === 'unknown' && !options.checkedSentMail)
      return this.#state
    this.#state = 'sending'
    let result: SendResult
    try {
      result = await this.transport().send(
        buildMime(this.review),
        this.review.threadId,
      )
    } catch {
      result = 'unknown'
    }
    if (result === 'unknown') this.#unsure = true
    this.#state = this.#unsure && result !== 'confirmed' ? 'unknown' : result
    return this.#state
  }
}

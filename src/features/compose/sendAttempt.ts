import { buildMime, type Review } from './draft'

export type SendResult = 'confirmed' | 'rejected' | 'unknown'
export interface SendTransport {
  send(mime: string): Promise<SendResult>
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
 * have gone out, so trying again needs the person to say they checked.
 */
export class SendAttempt {
  #state: 'ready' | 'sending' | SendResult = 'ready'
  constructor(
    private readonly review: Review,
    private readonly transport: SendTransport,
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
    try {
      this.#state = await this.transport.send(buildMime(this.review))
    } catch {
      this.#state = 'unknown'
    }
    return this.#state
  }
}

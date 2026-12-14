export interface ReaderMetrics {
  requestAttempts: number
  retries: number
  successes: number
  failures: number
  cancellations: number
  unsupported: number
  totalDurationMs: number
  lastDurationMs: number | null
}
type ReaderEvent = {
  name:
    'attempt' | 'retry' | 'success' | 'failure' | 'cancelled' | 'unsupported'
  durationMs?: number
}
const defaults = (): ReaderMetrics => ({
  requestAttempts: 0,
  retries: 0,
  successes: 0,
  failures: 0,
  cancellations: 0,
  unsupported: 0,
  totalDurationMs: 0,
  lastDurationMs: null,
})
/** Content-free aggregates; reset invalidates callbacks from the prior authorization epoch. */
export class ReaderInstrumentation {
  #metrics = Object.freeze(defaults())
  #epoch = 0
  #listeners = new Set<() => void>()
  snapshot = () => this.#metrics
  subscribe = (listener: () => void) => {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }
  reset = () => {
    this.#epoch++
    this.#metrics = Object.freeze(defaults())
    this.#listeners.forEach((listener) => listener())
  }
  begin() {
    const epoch = this.#epoch
    return (event: ReaderEvent) => {
      if (epoch !== this.#epoch) return
      const metrics = { ...this.#metrics }
      const keys = {
        attempt: 'requestAttempts',
        retry: 'retries',
        success: 'successes',
        failure: 'failures',
        cancelled: 'cancellations',
        unsupported: 'unsupported',
      } as const
      if (!Object.hasOwn(keys, event.name)) return
      const key = keys[event.name]
      if (!key) return
      metrics[key]++
      if (
        ['success', 'failure', 'cancelled'].includes(event.name) &&
        typeof event.durationMs === 'number' &&
        Number.isFinite(event.durationMs) &&
        event.durationMs >= 0
      ) {
        metrics.lastDurationMs = event.durationMs
        metrics.totalDurationMs += event.durationMs
      }
      this.#metrics = Object.freeze(metrics)
      this.#listeners.forEach((listener) => listener())
    }
  }
}

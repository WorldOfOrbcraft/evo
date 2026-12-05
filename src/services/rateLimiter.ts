import { Admission, abortableDelay } from '@dajiaohuang/orbcraft/data/concurrency'

/** Runs requests one at a time, at least `minGapMs` after the last successful one. */
export class RateLimiter {
  private readonly admission: Admission
  private readonly minGap: number
  private lastRequestTime = 0

  constructor(minGapMs = 200, maxQueueSize = 50) {
    this.minGap = minGapMs
    this.admission = new Admission(1, {
      maxWaiting: maxQueueSize,
      queueFullError: () => new Error('Rate limiter: too many queued requests'),
    })
  }

  enqueue<T>(fn: () => Promise<T>): Promise<T> {
    return this.admission.run(async () => {
      await abortableDelay(Math.max(0, this.lastRequestTime + this.minGap - Date.now()))
      try {
        const result = await fn()
        this.lastRequestTime = Date.now()
        return result
      } catch (err) {
        throw err instanceof Error ? err : new Error(String(err))
      }
    })
  }

  get pending(): number {
    return this.admission.diagnostics.waiting
  }
}

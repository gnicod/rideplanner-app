/** Why a wait ended: the signal's reason when it is an Error */
function reasonOf(signal: AbortSignal): Error {
  return signal.reason instanceof Error ? signal.reason : new Error('slot wait cancelled')
}

/**
 * A fixed number of slots, handed out lowest priority first (then first come). Used twice:
 * the loop builder's calls in flight (its refine steps go before its extra tries) and
 * BatchRouterService's requests on brouter-batch (never more than its threads minus one,
 * across every job in this pod, so the readiness probe always finds a free thread).
 *
 * acquire() resolves to a release function; call it exactly once. A wait cancelled by its
 * signal leaves the queue and rejects with the signal's reason (no slot is taken)
 */
export class Slots {
  private active = 0
  private seq = 0
  private readonly waiting: { priority: number; seq: number; grant: () => void }[] = []

  constructor(readonly size: number) {
    if (!Number.isInteger(size) || size < 1) throw new Error(`Slots size must be a positive integer, got ${size}`)
  }

  /** Slots taken right now */
  get busy(): number {
    return this.active
  }

  /** Waits not yet granted */
  get queued(): number {
    return this.waiting.length
  }

  acquire(priority = 0, signal?: AbortSignal): Promise<() => void> {
    if (signal?.aborted) return Promise.reject(reasonOf(signal))
    if (this.active < this.size && this.waiting.length === 0) {
      this.active++
      return Promise.resolve(this.releaser())
    }
    return new Promise((resolve, reject) => {
      const entry = {
        priority,
        seq: this.seq++,
        grant: () => {
          signal?.removeEventListener('abort', onAbort)
          resolve(this.releaser())
        },
      }
      const onAbort = () => {
        const i = this.waiting.indexOf(entry)
        if (i >= 0) this.waiting.splice(i, 1)
        reject(reasonOf(signal!))
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      this.waiting.push(entry)
      this.waiting.sort((a, b) => a.priority - b.priority || a.seq - b.seq)
    })
  }

  private releaser(): () => void {
    let done = false
    return () => {
      if (done) return
      done = true
      const next = this.waiting.shift()
      // The slot passes straight to the next wait (active unchanged), else it frees up
      if (next) next.grant()
      else this.active--
    }
  }
}

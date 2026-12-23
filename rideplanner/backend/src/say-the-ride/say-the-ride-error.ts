/** Machine codes the client maps to its own wording; never the model's or BRouter's text */
export type SayTheRideErrorCode =
  | 'MODEL_UNAVAILABLE'
  | 'MODEL_UNREADABLE'
  | 'ROUTER_UNAVAILABLE'
  | 'USER_DAILY_LIMIT'
  | 'GLOBAL_DAILY_LIMIT'
  | 'CAPS_UNAVAILABLE'

export class SayTheRideError extends Error {
  constructor(
    readonly code: SayTheRideErrorCode,
    detail?: string,
  ) {
    super(detail ? `${code}: ${detail}` : code)
    this.name = 'SayTheRideError'
  }
}

/**
 * A loop candidate BRouter is still working on after the caller's limit (most often a via it
 * can't reach, such as an island off the coast: it searches until its own timeout). The
 * caller stops waiting; the request keeps its slot until BRouter answers
 */
export class RouteTooSlow extends Error {
  constructor(readonly afterMs: number) {
    super(`no answer after ${afterMs} ms`)
    this.name = 'RouteTooSlow'
  }
}

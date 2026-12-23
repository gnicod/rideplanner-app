// Connection state of one sensor, as a pure state machine (spec A6, A7). The device
// manager feeds it events and runs the effect it returns (a retry after `retryInMs`).
// A drop retries at once-ish and backs off 0.5 / 1 / 2 s, then every 2 s, and gives up 30 s
// after the drop with a reason the rider can act on. Never a silent drop.

export type FailReason = 'btOff' | 'btDenied' | 'noAnswer' | 'reconnectFailed'
  /** A Zwift controller without its button service open (Click v2 / Ride v2 locked to Zwift), or not a controller */
  | 'notController'
  /** A Zwift Play: its buttons are encrypted */
  | 'encrypted'

export type LinkState =
  | { status: 'idle' }
  | { status: 'connecting' }
  | { status: 'connected' }
  | { status: 'lost'; since: number; attempt: number }
  | { status: 'failed'; reason: FailReason }

export type LinkEvent =
  /** The rider tapped Connect or Reconnect */
  | { type: 'connect' }
  /** The chooser was closed without a pick: back where we were, no message */
  | { type: 'cancel' }
  | { type: 'connected' }
  | { type: 'error'; reason: FailReason }
  /** gattserverdisconnected while connected */
  | { type: 'drop'; now: number }
  /** One automatic reconnect attempt failed */
  | { type: 'retryFailed'; now: number }
  /** The rider tapped × */
  | { type: 'disconnect' }

export interface LinkStep {
  state: LinkState
  /** Run one reconnect attempt after this many ms */
  retryInMs?: number
  /** The link came back by itself after a drop (the "Trainer back." toast) */
  back?: boolean
}

export const RETRY_DELAYS_MS = [500, 1000, 2000] as const
export const GIVE_UP_MS = 30_000

/** Wait before reconnect attempt `attempt` (1-based) */
export function retryDelay(attempt: number): number {
  return RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length) - 1]
}

export const IDLE: LinkState = { status: 'idle' }

export function linkStep(state: LinkState, ev: LinkEvent): LinkStep {
  switch (ev.type) {
    case 'connect':
      return { state: { status: 'connecting' } }
    case 'cancel':
      return { state: state.status === 'connecting' ? IDLE : state }
    case 'connected':
      return { state: { status: 'connected' }, back: state.status === 'lost' }
    case 'error':
      // A manual attempt failed; automatic attempts report retryFailed instead
      return { state: { status: 'failed', reason: ev.reason } }
    case 'drop':
      if (state.status !== 'connected') return { state }
      return { state: { status: 'lost', since: ev.now, attempt: 1 }, retryInMs: retryDelay(1) }
    case 'retryFailed': {
      if (state.status !== 'lost') return { state }
      const left = GIVE_UP_MS - (ev.now - state.since)
      if (left <= 0) return { state: { status: 'failed', reason: 'reconnectFailed' } }
      const attempt = state.attempt + 1
      return { state: { ...state, attempt }, retryInMs: Math.min(retryDelay(attempt), left) }
    }
    case 'disconnect':
      return { state: IDLE }
  }
}

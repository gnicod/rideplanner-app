import { trackDevice, type ConnectionSource } from '../analytics'
import type { DeviceTarget } from './device-profile'
import type { FailReason, LinkState } from './reconnect'

export function chooserFailed(target: DeviceTarget, name: string | undefined, why: FailReason | 'cancel' | 'unsupported') {
  const operation = name === undefined ? 'pair' : 'reconnect'
  if (why === 'cancel') trackDevice(`${operation}_cancel`, target, 'chooser', name)
  else trackDevice(`${operation}_failed`, target, 'chooser', name, why)
}

// One per link. Intermediate retries stay in 'lost'. A sleeping device can also
// be polled indefinitely in 'failed', so only report the first such failure.
export class ConnectionAnalytics {
  private failed = false

  result(target: DeviceTarget, name: string | undefined, state: LinkState,
    source: ConnectionSource, advertisedModel?: string) {
    if (state.status !== 'connected' && state.status !== 'failed') return
    if (source === 'automatic' && state.status === 'failed' && this.failed) return
    this.failed = state.status === 'failed'
    const pairing = source === 'chooser'
    const event = state.status === 'failed' ? (pairing ? 'pair_failed' : 'reconnect_failed')
      : pairing ? 'pair_connected' : 'reconnect_success'
    trackDevice(event, target, source, name, state.status === 'failed' ? state.reason : undefined, advertisedModel)
  }
}

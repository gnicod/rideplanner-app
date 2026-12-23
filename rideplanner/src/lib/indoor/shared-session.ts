// One Bluetooth session for the whole Ride app (founder request): the trainer, sensors and
// Zwift Click paired in the Garage or in a ride stay connected from screen to screen. A ride
// ends with resetRide() (its recorder, ghosts and race go), never with the devices; they are
// let go only by an explicit disconnect, a sign-out (disposeSharedSession) or the tab closing.
// Real drops still go through the device manager's reconnect, unchanged.

import { IndoorSession } from './indoor-session'
import { bluetooth } from './web-bluetooth'

let shared: IndoorSession | null = null
let unload: (() => void) | null = null

/** The page's session, opened on first use (open() is idempotent) */
export function getSharedSession(): IndoorSession {
  if (!shared) {
    shared = new IndoorSession(bluetooth(), 0)
    if (typeof window !== 'undefined') {
      // Tab closing or navigating away (not bfcache-restorable with live GATT links): let go
      unload = () => disposeSharedSession()
      window.addEventListener('pagehide', unload)
    }
  }
  shared.open()
  return shared
}

/** Sign-out or the tab going away: every device let go; the next use starts a fresh session */
export function disposeSharedSession(): void {
  const s = shared
  shared = null
  if (unload && typeof window !== 'undefined') window.removeEventListener('pagehide', unload)
  unload = null
  s?.close()
}

/** Tests only: is a session alive */
export function hasSharedSession(): boolean {
  return shared !== null
}

/** A page reload would abandon the recorder or release active Bluetooth links. */
export function rideSessionBusy(): boolean {
  if (!shared) return false
  if (shared.recorder) return true
  const s = shared.getSnapshot()
  return [s.trainer, s.power, s.hr, s.cadence, s.shifter, ...s.controllers]
    .some(device => device.link.status !== 'idle' && device.link.status !== 'failed')
}

import { deviceProfile, type DeviceTarget } from './indoor/device-profile'
import type { FailReason } from './indoor/reconnect'
import { currentOwner, DEVICE } from './access'
import type { RideRoute } from '../ride/use-hash-route'
import type { SaveStatus } from './indoor/ride-sync'

type Screen = RideRoute['name'] | NonNullable<Extract<RideRoute, { name: 'home' }>['page']> | 'comingSoon' | 'accountRequired'
type EventName = `ride_view_${Screen}` | 'ride_open' | 'planner_open' | 'companion_open'
  | 'planner_launch_ride' | 'login_start' | 'garage_open'
  | 'ride_setup' | 'ride_ready' | 'ride_load_error' | 'ride_start' | 'ride_finish' | 'ride_exit'
  | 'ride_sync' | 'ride_saved' | 'ride_save_error' | 'ride_resume' | 'ride_discard'
  | 'companion_connected' | 'companion_tab'
type Properties = {
  mode?: 'sim' | 'trainer'
  activity?: 'ride' | 'race' | 'workout'
  course?: 'world' | 'roads' | 'journey'
  outcome?: 'preview' | 'early' | 'finished' | 'ended'
  status?: SaveStatus
  tab?: 'Remote' | 'Map' | 'Workout' | 'Race' | 'Scene' | 'Edit' | 'Connection'
}

type DeviceEvent = 'pair_start' | 'pair_cancel' | 'pair_failed' | 'pair_connected'
  | 'reconnect_success' | 'reconnect_failed' | 'reconnect_cancel'
export type ConnectionSource = 'chooser' | 'manual' | 'automatic'
type Failure = FailReason | 'unsupported' | 'authError' | 'ended'
type DeviceProperties = ReturnType<typeof deviceProfile> & { source: ConnectionSource; reason?: Failure }

// Keep untrusted Bluetooth labels out of the generic event properties.
export function trackDevice(event: DeviceEvent, target: DeviceTarget, source: ConnectionSource,
  name?: string, reason?: Failure, advertisedModel?: string) {
  send(event, { ...deviceProfile(target, name, advertisedModel), source, reason })
}

let reported = false
let screen: Screen | undefined

// Only fixed labels. Never include a route, an account identifier or sensor readings.
function send(name?: EventName | DeviceEvent, properties?: Properties | DeviceProperties) {
  const endpoint = import.meta.env.VITE_UMAMI_ENDPOINT
  if (!endpoint || import.meta.env.VITE_LOCAL_ONLY === '1') return
  try {
    if (navigator.doNotTrack === '1' || localStorage.getItem('umami.disabled') === '1') return
    if (new URL(endpoint).protocol !== 'https:') return
    const area = location.pathname.split('/')[1]
    const ride = import.meta.env.VITE_UMAMI_RIDE_ID
    const site = area === 'ride' ? ride : area === 'companion' ? import.meta.env.VITE_UMAMI_COMPANION_ID : undefined
    // Keep each app's page views in its own report. The shared Ride report
    // also receives funnel events from the independently hosted landing pages.
    const website = (name && ride) || site || import.meta.env.VITE_UMAMI_WEBSITE_ID
    if (!website) return
    const url = area === 'ride' ? '/ride/' : area === 'companion' ? '/companion/' : '/'
    const data = name ? { access: currentOwner() === DEVICE ? 'guest' : 'account', screen, ...properties } : undefined
    void fetch(endpoint, {
      method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true, redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'event', payload: { website, hostname: location.hostname, url, name, data } }),
    }).catch(() => undefined)
    return true
  } catch {
    // Blocked storage, invalid configuration or unavailable fetch must not affect riding.
  }
}

export function track(name: EventName, properties?: Properties) {
  send(name, properties)
}

export function reportPage() {
  if (reported || typeof location === 'undefined') return
  if (!send()) return
  reported = true
  const area = location.pathname.split('/')[1]
  track(area === 'ride' ? 'ride_open' : area === 'companion' ? 'companion_open' : 'planner_open')
}

export function reportRideScreen(next: Screen) {
  if (next === screen) return
  screen = next
  track(`ride_view_${next}`)
  if (next === 'garage' || next === 'rider') track('garage_open')
}

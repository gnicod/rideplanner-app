import { decodeGeohash } from './geohash'
import type { PresenceApp, PresenceDevice, PresenceTier } from './dto/presence-beat.dto'

/** What is kept of one open tab for 90 s: no user id, no precise place */
export interface PresenceEntry {
  app: PresenceApp
  screen: string
  mode?: string
  tier?: PresenceTier
  geohash?: string
  device: PresenceDevice
  signedIn: boolean
}

export interface LabelCount<L extends string> {
  labels: Record<L, string>
  value: number
}

export interface PresenceAggregate {
  sessions: Array<LabelCount<'app' | 'screen' | 'mode' | 'device' | 'signed_in'>>
  tiers: Array<LabelCount<'app' | 'tier'>>
  geo: Array<LabelCount<'app' | 'geohash' | 'lat' | 'lon'>>
}

function tally<L extends string>(rows: Array<Record<L, string>>): Array<LabelCount<L>> {
  const out = new Map<string, LabelCount<L>>()
  for (const labels of rows) {
    const key = JSON.stringify(labels)
    const hit = out.get(key)
    if (hit) hit.value++
    else out.set(key, { labels, value: 1 })
  }
  return [...out.values()]
}

/** Live tabs counted per label set: sessions by screen/mode/device, tiers, and ~20 km cells */
export function aggregatePresence(entries: PresenceEntry[]): PresenceAggregate {
  const sessions = tally(
    entries.map((e) => ({
      app: e.app,
      screen: e.screen,
      mode: e.mode ?? 'none',
      device: e.device,
      signed_in: e.signedIn ? 'true' : 'false',
    })),
  )
  const tiers = tally(entries.filter((e) => e.tier).map((e) => ({ app: e.app, tier: e.tier as string })))
  const geoRows: Array<Record<'app' | 'geohash' | 'lat' | 'lon', string>> = []
  for (const e of entries) {
    const centre = e.geohash ? decodeGeohash(e.geohash) : null
    if (!centre || !e.geohash) continue
    geoRows.push({ app: e.app, geohash: e.geohash, lat: centre.lat.toFixed(2), lon: centre.lon.toFixed(2) })
  }
  return { sessions, tiers, geo: tally(geoRows) }
}

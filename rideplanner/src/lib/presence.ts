// Live presence (backend src/presence): which screen an open tab is on, for the team's Grafana
// board. Nothing identifies a person: a random id per tab and a ~20 km cell (4-character
// geohash), never a precise place. Every helper here fails silently.

export type PresenceApp = 'planner' | 'ride'
export type PresenceDevice = 'phone' | 'tablet' | 'desktop'

/** What a screen deeper in the tree (the 3D world) adds on top of the app's own screen */
export interface PresenceDetail {
  screen?: string
  mode?: string
  tier?: string
  lat?: number
  lng?: number
}

const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz'
const SID_KEY = 'rideplanner:presence-sid'

/** Geohash of a point, 4 characters at most (~39 x 20 km): the backend refuses anything finer */
export function geohash4(lat: number, lng: number): string | undefined {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return undefined
  const latR = [-90, 90]
  const lngR = [-180, 180]
  let out = ''
  let even = true
  let bits = 0
  let n = 0
  while (out.length < 4) {
    const r = even ? lngR : latR
    const v = even ? lng : lat
    const mid = (r[0] + r[1]) / 2
    if (v >= mid) {
      n = (n << 1) | 1
      r[0] = mid
    } else {
      n <<= 1
      r[1] = mid
    }
    even = !even
    if (++bits === 5) {
      out += BASE32[n]
      bits = 0
      n = 0
    }
  }
  return out
}

let memorySid: string | null = null

function randomSid(): string {
  const bytes = new Uint8Array(12)
  crypto.getRandomValues(bytes)
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** A random id for this tab (sessionStorage: a reload keeps it, a new tab gets its own) */
export function presenceSid(): string {
  try {
    const stored = sessionStorage.getItem(SID_KEY)
    if (stored && /^[A-Za-z0-9_-]{8,40}$/.test(stored)) return stored
    const sid = randomSid()
    sessionStorage.setItem(SID_KEY, sid)
    return sid
  } catch {
    memorySid ??= randomSid()
    return memorySid
  }
}

export function presenceDevice(): PresenceDevice {
  try {
    const coarse = window.matchMedia('(pointer: coarse)').matches
    if (!coarse) return 'desktop'
    return Math.min(window.screen.width, window.screen.height) < 600 ? 'phone' : 'tablet'
  } catch {
    return 'desktop'
  }
}

/** The browser's Do Not Track: no beat at all */
export const presenceOptedOut = () => typeof navigator !== 'undefined' && navigator.doNotTrack === '1'

/** A short lowercase slug (the backend's label rule), or undefined */
export function presenceSlug(v: string | undefined): string | undefined {
  if (!v) return undefined
  const s = v.toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 24)
  return s || undefined
}

// The detail a deeper screen sets (World3dView: get-ready / riding / results, the ride mode, the
// detail tier, the route start). A plain module value plus listeners: no React state, no render
let detail: PresenceDetail | null = null
const listeners = new Set<() => void>()

export function setPresenceDetail(next: PresenceDetail | null): void {
  const same = JSON.stringify(next) === JSON.stringify(detail)
  if (same) return
  detail = next
  for (const l of listeners) l()
}

export const getPresenceDetail = () => detail

export function subscribePresenceDetail(onChange: () => void): () => void {
  listeners.add(onChange)
  return () => listeners.delete(onChange)
}

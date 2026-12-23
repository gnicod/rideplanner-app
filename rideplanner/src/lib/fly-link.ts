// A share link that opens the 3D view at a km: `?s=<token>&fly=<km>&x=<1|1.5|2>`. Pure, no
// store and no React (vitest: fly-link.test.ts).
//
// Share link relief ruling (council 2026-10-01-21): the sender's factor applies to that view
// only. `x` accepts 1, 1.5 or 2, anything else is ignored (the view stays 1x). A link never
// reads or writes the recipient's stored factor or 3D setting.
// No autoplay ruling (same session): a link opens paused at the km, on any device.

import { DEFAULT_RELIEF, RELIEF_FACTORS, type ReliefFactor } from './map-camera-state'
import type { ElevationPoint } from '../types'

export const FLY_PARAM = 'fly'
export const FLY_RELIEF_PARAM = 'x'

/** What a link asks for: the km to open at and the sender's relief factor */
export interface FlyLink {
  km: number
  relief: ReliefFactor
}

/** The km a link carries: one decimal, like the HUD ("km 42.3") */
export function flyKm(distanceM: number): number {
  return Math.round(Math.max(0, distanceM) / 100) / 10
}

/** `&fly=42.3&x=2`, appended to a `?s=` link */
export function flyLinkQuery(link: FlyLink): string {
  return `&${FLY_PARAM}=${link.km.toFixed(1)}&${FLY_RELIEF_PARAM}=${link.relief}`
}

/** Only the literal 1, 1.5 or 2: "2.0", "3" or "" leave the view at true relief */
export function parseFlyRelief(raw: string | null): ReliefFactor {
  const match = RELIEF_FACTORS.find((f) => String(f) === raw)
  return match ?? DEFAULT_RELIEF
}

/** The link's km and relief, or null when it has no usable `fly` */
export function parseFlyLink(params: URLSearchParams): FlyLink | null {
  const raw = params.get(FLY_PARAM)
  if (raw === null || raw.trim() === '') return null
  const km = Number(raw)
  if (!Number.isFinite(km) || km < 0) return null
  return { km, relief: parseFlyRelief(params.get(FLY_RELIEF_PARAM)) }
}

/** Metres along the route for a link's km, kept on the route */
export function flyStartM(km: number, totalM: number): number {
  return Math.min(Math.max(0, km * 1000), Math.max(0, totalM))
}

/** The route's position at a distance (linear between samples) */
export function pointAt(data: readonly ElevationPoint[], distanceM: number): { lng: number; lat: number } | null {
  if (data.length === 0) return null
  if (distanceM <= data[0].distance) return { lng: data[0].lng, lat: data[0].lat }
  for (let i = 1; i < data.length; i++) {
    const b = data[i]
    if (b.distance < distanceM) continue
    const a = data[i - 1]
    const seg = b.distance - a.distance
    const t = seg > 0 ? (distanceM - a.distance) / seg : 0
    return { lng: a.lng + (b.lng - a.lng) * t, lat: a.lat + (b.lat - a.lat) * t }
  }
  const last = data[data.length - 1]
  return { lng: last.lng, lat: last.lat }
}

/**
 * Whether this device can draw the 3D flight: MapLibre 5 needs WebGL 2. Without it the link
 * opens in 2D at the km with "3D not available on this device"
 */
export function supports3D(doc: Pick<Document, 'createElement'> | undefined = globalThis.document): boolean {
  try {
    const canvas = doc?.createElement('canvas')
    return !!canvas?.getContext('webgl2')
  } catch {
    return false
  }
}

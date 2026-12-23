// Pure helpers for the printable roadbook: timeline rows, row caps, profile and map
// geometry. No React, no store: the ETA is injected, so the estimator can be swapped
// without touching this file.

import type { DetectedClimb } from './climbs'

/** Distance along the route (metres) -> arrival time, or null without a profile */
export type EtaAt = (distance: number) => Date | null

interface Sample {
  distance: number
  elevation: number
}

interface LatLng {
  lat: number
  lng: number
}

/** ETA window half-width, as a fraction of the elapsed riding time (a ±10% pace) */
export const ETA_WINDOW_FRACTION = 0.1

/** Row caps that keep the sheet on one A4 page for a long day */
export const MAX_TIMELINE_ROWS = 16
export const MAX_CLIMB_ROWS = 10
export const MAX_NOTE_ROWS = 12
export const MAX_REFILL_ROWS = 10

const TIMELINE_STEPS_KM = [2, 5, 10, 20, 25, 50, 100]

/**
 * Distance and D+ in the sheet's header: the day's (a leg from buildLegs, the Days list's
 * figures) or the whole route's (selectRouteStats, the screen's). Never recomputed on the
 * sheet's own slice, so paper, screen and FIT read the same number
 */
export function sheetFigures(
  leg: { distance: number; gain: number } | null,
  route: { distance: number; gain: number },
): { distance: number; gain: number } {
  return leg ? { distance: leg.distance, gain: leg.gain } : { distance: route.distance, gain: route.gain }
}

/** Smallest round km step that keeps the timeline under `maxRows` intermediate rows */
export function timelineStepKm(totalM: number, maxRows = MAX_TIMELINE_ROWS): number {
  const km = totalM / 1000
  for (const step of TIMELINE_STEPS_KM) {
    if (Math.floor(km / step) <= maxRows - 2) return step
  }
  return TIMELINE_STEPS_KM[TIMELINE_STEPS_KM.length - 1]
}

export interface TimelineRow {
  distance: number // metres
  elevation: number
  eta: Date | null
  /** Elapsed riding seconds since the start */
  elapsed: number | null
  /** Earliest and latest arrival for a ±ETA_WINDOW_FRACTION pace */
  early: Date | null
  late: Date | null
}

/** Elevation at a distance, linearly interpolated */
export function elevationAt(data: Sample[], distance: number): number {
  if (data.length === 0) return 0
  if (distance <= data[0].distance) return data[0].elevation
  const last = data.length - 1
  if (distance >= data[last].distance) return data[last].elevation
  let lo = 0
  let hi = last
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (data[mid].distance <= distance) lo = mid
    else hi = mid
  }
  const span = data[hi].distance - data[lo].distance
  const t = span > 0 ? (distance - data[lo].distance) / span : 0
  return data[lo].elevation + t * (data[hi].elevation - data[lo].elevation)
}

/** One row per step km, plus the start and the finish */
export function buildTimeline(data: Sample[], etaAt: EtaAt, departure: Date, stepKm?: number): TimelineRow[] {
  if (data.length < 2) return []
  const total = data[data.length - 1].distance
  const step = (stepKm ?? timelineStepKm(total)) * 1000
  const distances = [0]
  for (let d = step; d < total - step * 0.25; d += step) distances.push(d)
  distances.push(total)
  return distances.map((distance) => {
    const eta = etaAt(distance)
    const elapsed = eta ? (eta.getTime() - departure.getTime()) / 1000 : null
    const shift = elapsed !== null ? elapsed * ETA_WINDOW_FRACTION * 1000 : 0
    return {
      distance,
      elevation: Math.round(elevationAt(data, distance)),
      eta,
      elapsed,
      early: eta ? new Date(eta.getTime() - shift) : null,
      late: eta ? new Date(eta.getTime() + shift) : null,
    }
  })
}

export interface NumberedClimb extends DetectedClimb {
  /** 1-based, in route order over every detected climb, so profile labels match the table */
  number: number
}

/** Number climbs in route order, then keep the biggest `max` (by gain) for the table */
export function pickClimbs(climbs: DetectedClimb[], max = MAX_CLIMB_ROWS): { all: NumberedClimb[]; shown: NumberedClimb[]; hidden: number } {
  const all = [...climbs]
    .sort((a, b) => a.startDist - b.startDist)
    .map((c, i) => ({ ...c, number: i + 1 }))
  if (all.length <= max) return { all, shown: all, hidden: 0 }
  const keep = new Set([...all].sort((a, b) => b.gain - a.gain).slice(0, max).map((c) => c.number))
  const shown = all.filter((c) => keep.has(c.number))
  return { all, shown, hidden: all.length - shown.length }
}

/** First `max` items and how many were cut */
export function capRows<T>(items: T[], max: number): { shown: T[]; hidden: number } {
  return items.length <= max ? { shown: items, hidden: 0 } : { shown: items.slice(0, max), hidden: items.length - max }
}

/** Riding duration as "4h05" (or "45 min") */
export function formatElapsed(seconds: number): string {
  const total = Math.max(0, Math.round(seconds / 60))
  const h = Math.floor(total / 60)
  const m = total % 60
  return h > 0 ? `${h}h${String(m).padStart(2, '0')}` : `${m} min`
}

// ── Elevation profile ───────────────────────────────────────────────────────

/** Average elevation in `bins` equal distance bins: a 20k point route draws as ~400 points */
export function downsampleProfile(data: Sample[], bins = 400): Sample[] {
  if (data.length <= bins) return data.map((p) => ({ distance: p.distance, elevation: p.elevation }))
  const total = data[data.length - 1].distance
  const out: Sample[] = [{ distance: 0, elevation: data[0].elevation }]
  let i = 0
  for (let b = 0; b < bins; b++) {
    const end = (total * (b + 1)) / bins
    let sum = 0
    let n = 0
    while (i < data.length && data[i].distance <= end) {
      sum += data[i].elevation
      n++
      i++
    }
    if (n > 0) out.push({ distance: (total * (b + 0.5)) / bins, elevation: sum / n })
  }
  out.push({ distance: total, elevation: data[data.length - 1].elevation })
  return out
}

/** Round axis bounds for an elevation range, with a little headroom */
export function elevationAxis(data: Sample[]): { min: number; max: number } {
  let min = Infinity
  let max = -Infinity
  for (const p of data) {
    if (p.elevation < min) min = p.elevation
    if (p.elevation > max) max = p.elevation
  }
  if (!isFinite(min)) return { min: 0, max: 100 }
  const span = Math.max(100, max - min)
  return { min: Math.floor((min - span * 0.05) / 50) * 50, max: Math.ceil((max + span * 0.15) / 50) * 50 }
}

// ── Map framing (Web Mercator, as MapLibre renders it with no bearing or pitch) ──

const TILE = 512

function mercX(lng: number): number {
  return (lng + 180) / 360
}

function mercY(lat: number): number {
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180)
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)
}

function unmercY(y: number): number {
  return (360 / Math.PI) * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - 90
}

export interface MapFrame {
  center: [number, number] // lng, lat
  zoom: number
  width: number
  height: number
}

/** Centre and zoom that fit the points in a width × height px frame with padding */
export function fitFrame(points: LatLng[], width: number, height: number, padding = 24, maxZoom = 15): MapFrame {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (const p of points) {
    const x = mercX(p.lng)
    const y = mercY(p.lat)
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }
  if (!isFinite(minX)) return { center: [0, 0], zoom: 1, width, height }
  const dx = Math.max(maxX - minX, 1e-9)
  const dy = Math.max(maxY - minY, 1e-9)
  const scale = Math.min((width - 2 * padding) / (dx * TILE), (height - 2 * padding) / (dy * TILE))
  const zoom = Math.min(maxZoom, Math.log2(scale))
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  return { center: [cx * 360 - 180, unmercY(cy)], zoom, width, height }
}

/** Pixel position of a point in a frame (same maths as MapLibre's mercator transform) */
export function projectInFrame(frame: MapFrame, p: LatLng): [number, number] {
  const ws = TILE * 2 ** frame.zoom
  const cx = mercX(frame.center[0]) * ws
  const cy = mercY(frame.center[1]) * ws
  return [mercX(p.lng) * ws - cx + frame.width / 2, mercY(p.lat) * ws - cy + frame.height / 2]
}

/** Drop points closer than `minPx` to the previous kept one: a light path for the SVG trace */
export function simplifyInFrame(frame: MapFrame, points: LatLng[], minPx = 1.5): Array<[number, number]> {
  const out: Array<[number, number]> = []
  for (let i = 0; i < points.length; i++) {
    const xy = projectInFrame(frame, points[i])
    const prev = out[out.length - 1]
    if (!prev || i === points.length - 1 || Math.hypot(xy[0] - prev[0], xy[1] - prev[1]) >= minPx) out.push(xy)
  }
  return out
}

/** The route point at a distance (nearest profile point at or after it) */
export function pointAtDistance<T extends LatLng & { distance: number }>(data: T[], distance: number): T | null {
  if (data.length === 0) return null
  let lo = 0
  let hi = data.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (data[mid].distance < distance) lo = mid + 1
    else hi = mid
  }
  return data[lo]
}

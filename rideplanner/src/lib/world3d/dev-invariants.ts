// Dev-only geometry checks for the 3D world review tool (tools/w3d-shots.mjs through
// window.__world3dDev). Cheap scans over the built world: is the ground ever over a road,
// does a side road's asphalt ever ride above ours, is the camera or the rider under ground.
// Nothing here runs in a normal session.

import { eachRoadPoint, sideClearanceOffsets, CLEARANCE_OFFSETS, RouteIndex, tangentAt, trackAt, type Track } from '@terrae/engine/routes'
import { type SideRoad, stretchAt, type Stretch, ROUTE_HALF_M } from '@terrae/engine/landscape'

export interface InvariantHit {
  /** Metres along our route */
  s: number
  /** How far it is off, metres (positive = broken) */
  by: number
  /** Side road class, when the hit is on a side road */
  cls?: string
}

export interface InvariantResult {
  name: string
  /** Points checked and points failing */
  checked: number
  failed: number
  /** The worst hits, worst first (at most `keep`) */
  worst: InvariantHit[]
}

export interface InvariantInput {
  track: Track
  stretches: readonly Stretch[]
  /**
   * `drawnAt`: where the chunk that built the road draws it (its own ground). A chunk builds the
   * whole lines in its map tiles, also over other chunks' stretches of our road, which it does
   * not draw; those copies keep our road's height as it was then (fine-profile.ts may move it
   * after), so they are not checked
   */
  sideRoads: ReadonlyArray<SideRoad & { drawnAt?: (x: number, z: number) => boolean }>
  /** Built terrain height at a local point, null off the mesh */
  heightAt: (x: number, z: number) => number | null
}

/**
 * Ground above our centre-line height by more than this pokes through the asphalt (its edge is
 * 5 cm up, the crown 7 cm): 0.12 let the green teeth at a tunnel exit through (0.11-0.17 m)
 */
export const TERRAIN_OVER_ROAD_M = 0.05
/** A side road's asphalt over our road by more than this shows as a slab on our road */
export const SIDE_OVER_ROUTE_M = 0.1

function pushWorst(list: InvariantHit[], hit: InvariantHit, keep: number) {
  list.push(hit)
  list.sort((a, b) => b.by - a.by)
  if (list.length > keep) list.length = keep
}

/** Ground over our road (tunnels skipped: the hill is meant to be above) */
export function terrainOverRoute({ track, stretches, heightAt }: InvariantInput, step = 2, keep = 10): InvariantResult {
  const out: InvariantResult = { name: 'terrain over our road', checked: 0, failed: 0, worst: [] }
  const skip = (s: number) => stretchAt(stretches, s, 'tunnel', 6) !== null || stretchAt(stretches, s, 'bridge', 2) !== null
  const offsets = CLEARANCE_OFFSETS.filter((o) => Math.abs(o) <= ROUTE_HALF_M - 0.1)
  for (let d = 0; d <= track.total; d += step) {
    if (skip(d)) continue
    const c = trackAt(track, d)
    const [tx, tz] = tangentAt(track, d)
    for (const o of offsets) {
      const h = heightAt(c.x + tz * o, c.z - tx * o)
      if (h === null) continue
      out.checked++
      const by = h - c.y
      if (by > TERRAIN_OVER_ROAD_M) {
        out.failed++
        pushWorst(out.worst, { s: d, by }, keep)
      }
    }
  }
  return out
}

/** Ground over a side road's asphalt (bridges skipped) */
export function terrainOverSideRoads({ track, sideRoads, heightAt }: InvariantInput, step = 4, keep = 10): InvariantResult {
  const out: InvariantResult = { name: 'terrain over side roads', checked: 0, failed: 0, worst: [] }
  const index = new RouteIndex(track)
  for (const r of sideRoads) {
    if (r.bridge) continue
    const offsets = sideClearanceOffsets(r.spec.half).filter((o) => Math.abs(o) <= r.spec.half)
    for (const p of eachRoadPoint(r.track, step, offsets)) {
      if (r.drawnAt && !r.drawnAt(p.x, p.z)) continue
      const h = heightAt(p.x, p.z)
      if (h === null) continue
      out.checked++
      const by = h - p.y
      if (by > TERRAIN_OVER_ROAD_M) {
        out.failed++
        const n = index.nearest(p.x, p.z, 3000)
        pushWorst(out.worst, { s: n.i >= 0 ? track.s[n.i] : -1, by, cls: r.cls }, keep)
      }
    }
  }
  return out
}

/** Side-road asphalt above ours inside our corridor (a slab across our road); bridges skipped */
export function sideOverRoute({ track, sideRoads }: InvariantInput, step = 2, keep = 10): InvariantResult {
  const out: InvariantResult = { name: 'side road above our road', checked: 0, failed: 0, worst: [] }
  const index = new RouteIndex(track)
  for (const r of sideRoads) {
    if (r.bridge) continue
    for (const p of eachRoadPoint(r.track, step, [0])) {
      if (r.drawnAt && !r.drawnAt(p.x, p.z)) continue
      const n = index.distanceToLine(p.x, p.z, ROUTE_HALF_M)
      if (n.i < 0 || n.d > ROUTE_HALF_M) continue
      out.checked++
      const by = p.y - track.y[n.i]
      if (by > SIDE_OVER_ROUTE_M) {
        out.failed++
        pushWorst(out.worst, { s: track.s[n.i], by, cls: r.cls }, keep)
      }
    }
  }
  return out
}

/** All the world-wide checks, run once per build */
export function worldInvariants(input: InvariantInput): InvariantResult[] {
  return [terrainOverRoute(input), terrainOverSideRoads(input), sideOverRoute(input)]
}

/** A point under the ground by more than `margin` (camera, rider): how far, or 0 */
export function belowGround(heightAt: InvariantInput['heightAt'], x: number, y: number, z: number, margin = 0.05): number {
  const h = heightAt(x, z)
  if (h === null) return 0
  return Math.max(0, h - y - margin)
}

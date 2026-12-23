import { rectPenetration, type Rect, RoadClearance } from '@terrae/engine/landscape'
import type { AtelierTrack, AtelierWorldData } from '../types'
import type { VillagePlan } from './village-layout'

export function footprint(x: number, z: number, yaw: number, w: number, d: number): Rect {
  return { cx: x, cz: z, ux: Math.cos(yaw), uz: -Math.sin(yaw), w, d }
}

// The scenic ribbon has a fixed width. Use the same segmented corridor index as
// live roads, with the drawn approach and exit included only for placement.
export class ScenicPlacement {
  private readonly road: RoadClearance
  private readonly occupied: Rect[] = []

  constructor(track: AtelierTrack, halfWidth: number, finish: AtelierWorldData['finishFrames'] = []) {
    const corridor = { ...track, n: track.n + finish.length }
    if (finish.length) {
      for (const axis of ['x', 'y', 'z', 's'] as const) {
        const values = new Float64Array(corridor.n)
        values.set(track[axis])
        finish.forEach((f, i) => { values[track.n + i] = f[axis] })
        corridor[axis] = values
      }
    }
    this.road = new RoadClearance({ ...track, n: 0 }, [{ track: corridor, half: halfWidth, cars: false }])
  }

  overRoad(r: Rect, margin = 0, slack = 0) {
    return !!this.road.hitRect(r.cx, r.cz, r.ux, r.uz, r.w / 2 + margin, r.d / 2 + margin, -1e6, 1e6, slack)
  }

  overlaps(r: Rect) {
    for (const other of this.occupied) {
      const reach = (r.w + r.d + other.w + other.d) * 0.5
      if (Math.abs(other.cx - r.cx) > reach || Math.abs(other.cz - r.cz) > reach) continue
      if (rectPenetration(other, r) > 0.01) return true
    }
    return false
  }

  reserve(r: Rect, margin = 0) {
    if (this.overRoad(r, margin) || this.overlaps(r)) return false
    this.occupied.push(r)
    return true
  }
}

// Keep each original array: the terrain and foliage queries close over them.
export function clearVillagePlan(data: AtelierWorldData, plan: VillagePlan) {
  const space = new ScenicPlacement(data.track, 4.15, data.finishFrames)
  // Reserve the fixed domes, towers and windmills before the procedural lots.
  if (data.id.startsWith('icon-')) {
    for (const lm of data.signatureLandmarks ?? []) {
      const w = 12 * (lm.scale ?? 1)
      space.reserve(footprint(lm.x, lm.z, lm.yaw, w, w))
    }
  }
  const keep = <T>(list: T[], valid: (item: T) => boolean) => list.splice(0, list.length, ...list.filter(valid))
  keep(plan.houses, h => {
    const w = data.regionStyle === 'paris-boulevard' ? Math.max(10.5, h.w * 1.25) : h.w
    const r = footprint(h.x, h.z, h.yaw, w, h.d)
    if (h.hasPergola && space.overRoad(r, 3.6)) h.hasPergola = false
    if (h.hasAwning && space.overRoad(r, 1.6)) h.hasAwning = false
    return space.reserve(r, 1.15)
  })
  keep(plan.plazas, p => !space.overRoad(footprint(p.cx, p.cz, p.yaw, p.width, p.depth)))
  keep(plan.parkedVehicles, v => space.reserve(footprint(v.x, v.z, v.yaw, v.kind === 'car' ? 4.8 : 2.2, 2.2)))
  keep(plan.cafeSpots, p => space.reserve(footprint(p.x, p.z, p.yaw, p.tables * 2.6, 3.2)))
  keep(plan.marketStalls, p => space.reserve(footprint(p.x, p.z, p.yaw, 3.6, 3.2)))
  keep(plan.benches, p => space.reserve(footprint(p.x, p.z, p.yaw, 2.2, 0.9)))
  keep(plan.lamps, p => space.reserve(footprint(p.x, p.z, p.yaw, 0.35, 0.35)))
  return space
}

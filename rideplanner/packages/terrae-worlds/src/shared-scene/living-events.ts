import * as THREE from 'three'
import { tangentAt, trackAt } from '@terrae/engine/simulation'
import type { CompiledWorld } from '../shared/open-world/world-map'
import type { LivingSite } from '../shared/open-world/living-worlds'
import { Stage } from './living-stage'

export const SHOW_SECONDS = 42
export const TRIGGER_M = 170

// Start once on entry, even on a reverse itinerary. Lingering, turning the
// camera or moving a metre backwards cannot restart the performance.
export function advanceShow(age: number, distance: number, dt: number) {
  if (dt <= 0) return age
  if (distance > 240) return 0
  if (age === 0 && distance > TRIGGER_M) return 0
  return Math.min(SHOW_SECONDS, age + dt)
}

export function runningHorses(g: Stage) {
  const coats = ['bay', 'grey', 'chestnut'] as const
  for (let i = 0; i < coats.length; i++) {
    const x = (i - 1) * 3.65,
      z = (i % 2) * 1.35
    const coat = coats[i]
    const phase = i * 2.08
    g.motion(0, 0, 0, 9.3, phase, 10)
    g.model(coat, x, 0, z)
    for (const front of [-1, 1])
      for (const side of [-1, 1]) {
        const joint = x + 0.64 * front
        g.motion(joint, 1.3, 0, 9.3, phase + (front * side > 0 ? Math.PI : 0), 9)
        g.model(`${coat}-leg`, joint, 1.3, z + side * 0.22)
      }
  }
  g.motion()
}

// A checked 200 m strip. Take the longest uninterrupted run on either
// verge and follow its actual grade. Never continue through a junction.
export function runningStrip(site: LivingSite, w: CompiledWorld, H: (x: number, z: number) => number) {
  const road = w.roads.get(site.road)!
  const track = road.track
  const samples = (sign: number) => {
    const lane = sign * ((road.def.half ?? 3.2) + 5.4)
    const points = []
    for (let i = -20; i <= 20; i++) {
      const s = site.s + i * 5
      if (s < 6 || s > track.total - 6) return
      const p = trackAt(track, s)
      const [dx, dz] = tangentAt(track, s)
      const x = p.x - lane * dz,
        z = p.z + lane * dx
      const h = H(x, z)
      if (Math.abs(h - p.y) > 2.6 || h < (w.def.waterLevel ?? 0) + 0.24 || w.roadNear(x, z).d < 6.7) return
      if (points.length && Math.abs(h - points[points.length - 1].h) > 1.05) return
      points.push({ x, z, h, rx: p.x, rz: p.z })
    }
    return points
  }
  const points = samples(1) ?? samples(-1)
  if (!points) return
  let dir = 0
  let cursor = 0
  return (mesh: THREE.Mesh, x: number, z: number, dt: number) => {
    let best = Infinity,
      at = 0
    for (let i = 0; i < points.length; i++) {
      const p = points[i],
        d = (x - p.rx) ** 2 + (z - p.rz) ** 2
      if (d < best) {
        best = d
        at = i
      }
    }
    if (!dir) {
      dir = at > 20 ? -1 : 1
      cursor = THREE.MathUtils.clamp(at + dir * 4, 0, 40)
    }
    if (dt > 0) {
      const target = THREE.MathUtils.clamp(at + dir * 4, 0, 40)
      cursor += dir * Math.min(Math.max(0, (target - cursor) * dir), dt * 3.4)
    }
    const a = Math.min(39, Math.floor(cursor)),
      u = cursor - a
    const p = points[a],
      q = points[a + 1]
    mesh.position.set(p.x + (q.x - p.x) * u, p.h + (q.h - p.h) * u, p.z + (q.z - p.z) * u)
    mesh.rotation.set(0, Math.atan2((p.z - q.z) * dir, (q.x - p.x) * dir), Math.atan2(dir * (q.h - p.h), 5), 'YZX')
  }
}

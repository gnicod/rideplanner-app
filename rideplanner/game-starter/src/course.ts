// The course: rings laid out ahead of the take-off in the world's frame (x east, z south, metres from the seed), lifted
// over the terrain once the ground is known, drawn as glowing tori, and the pass test (the plane's path through a ring's
// disc between two steps). The layout is a gentle slalom: each ring 800-1100 m after the last, the course turning 20-45
// degrees left or right in turn, from a seeded random so a seed always gives the same course.

import * as THREE from 'three'
import type { Vec3 } from '@terrae/engine'

export interface Ring {
  x: number
  y: number
  z: number
  /** The way through the ring (unit, horizontal) */
  nx: number
  nz: number
  /** Over the highest ground around it, m (the y is ground + this) */
  clearance: number
  /** Ground known and y set */
  lifted: boolean
}

/** The ring's inner radius, m (generous: an arcade course) */
export const RING_R = 30
/** The highest ground within this radius of the ring sets its height, m */
export const LIFT_RADIUS_M = 250
export const FIRST_RING_M = 900

/** A small seeded random (mulberry32) */
function rand(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The course from the take-off point and heading (rad, 0 = north, clockwise) */
export function layoutCourse(x0: number, z0: number, heading: number, count: number, seed: number): Ring[] {
  const r = rand(seed)
  const rings: Ring[] = []
  let h = heading
  let x = x0
  let z = z0
  for (let i = 0; i < count; i++) {
    const step = i === 0 ? FIRST_RING_M : 800 + r() * 300
    const nx = Math.sin(h)
    const nz = -Math.cos(h)
    x += nx * step
    z += nz * step
    rings.push({ x, y: 0, z, nx, nz, clearance: 70 + r() * 70, lifted: false })
    h += (i % 2 === 0 ? 1 : -1) * ((20 + r() * 25) * Math.PI) / 180
  }
  // Each ring faces the average of the way in and the way out (the last one the way in)
  for (let i = 0; i < rings.length - 1; i++) {
    const a = rings[i]
    const b = rings[i + 1]
    const ox = b.x - a.x
    const oz = b.z - a.z
    const ol = Math.hypot(ox, oz) || 1
    const mx = a.nx + ox / ol
    const mz = a.nz + oz / ol
    const ml = Math.hypot(mx, mz) || 1
    a.nx = mx / ml
    a.nz = mz / ml
  }
  return rings
}

/** Sets each ring's height over the highest ground about it; false while some ring has no ground known yet */
export function liftCourse(rings: Ring[], groundAt: (x: number, z: number) => number): boolean {
  let all = true
  for (const ring of rings) {
    if (ring.lifted) continue
    let top = -Infinity
    for (let k = 0; k <= 8; k++) {
      const a = (k * Math.PI) / 4
      const d = k === 8 ? 0 : LIFT_RADIUS_M
      const g = groundAt(ring.x + Math.cos(a) * d, ring.z + Math.sin(a) * d)
      if (Number.isFinite(g) && g > top) top = g
    }
    if (top === -Infinity) {
      all = false
      continue
    }
    ring.y = Math.max(top, 0) + ring.clearance + RING_R
    ring.lifted = true
  }
  return all
}

/** True when the path a -> b went through the ring's disc, front to back */
export function throughRing(ring: Ring, a: Vec3, b: Vec3): boolean {
  if (!ring.lifted) return false
  const da = (a.x - ring.x) * ring.nx + (a.z - ring.z) * ring.nz
  const db = (b.x - ring.x) * ring.nx + (b.z - ring.z) * ring.nz
  if (!(da < 0 && db >= 0)) return false
  const t = da / (da - db)
  const x = a.x + (b.x - a.x) * t - ring.x
  const y = a.y + (b.y - a.y) * t - ring.y
  const z = a.z + (b.z - a.z) * t - ring.z
  return x * x + y * y + z * z <= RING_R * RING_R
}

/** The rings' meshes: a torus each (facing its way through) and a beam down to the ground for the next one */
export class CourseView {
  readonly group = new THREE.Group()
  private readonly tori: THREE.Mesh[] = []
  private readonly beam: THREE.Mesh
  private readonly next = new THREE.MeshBasicMaterial({ color: 0xffd23a })
  private readonly later = new THREE.MeshBasicMaterial({ color: 0xf3f6ff, transparent: true, opacity: 0.55 })
  private readonly done = new THREE.MeshBasicMaterial({ color: 0x4fe08a, transparent: true, opacity: 0.35 })

  constructor(rings: readonly Ring[]) {
    const geo = new THREE.TorusGeometry(RING_R, 2.4, 8, 40)
    for (const ring of rings) {
      const m = new THREE.Mesh(geo, this.later)
      m.rotation.y = Math.atan2(ring.nx, ring.nz)
      m.visible = false
      this.tori.push(m)
      this.group.add(m)
    }
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 1, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.45 }))
    this.beam.visible = false
    this.group.add(this.beam)
  }

  /** Positions and colours: rings before `nextIdx` passed, that one next */
  update(rings: readonly Ring[], nextIdx: number, groundAt: (x: number, z: number) => number): void {
    rings.forEach((ring, i) => {
      const m = this.tori[i]
      m.visible = ring.lifted
      m.position.set(ring.x, ring.y, ring.z)
      m.material = i < nextIdx ? this.done : i === nextIdx ? this.next : this.later
    })
    const n = rings[nextIdx]
    this.beam.visible = !!n?.lifted
    if (n?.lifted) {
      const g = groundAt(n.x, n.z)
      const base = Number.isFinite(g) ? g : n.y - n.clearance - RING_R
      const h = Math.max(1, n.y - RING_R - base)
      this.beam.scale.set(1, h, 1)
      this.beam.position.set(n.x, base + h / 2, n.z)
    }
  }
}

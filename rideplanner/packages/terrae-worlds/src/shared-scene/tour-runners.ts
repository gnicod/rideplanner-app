import { dirtyInstances } from '../../instance-updates'
import * as THREE from 'three'
import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'

const capacity = 12
export function runAlong(t: number, speed: number) {
  // A short acceleration, four to six seconds alongside, then a gradual
  // return to the verge. Integrate both ramps so the feet stop with the fan.
  const a = Math.max(0, Math.min(7, t))
  const out = Math.max(0, a - 5.5)
  const stride = a < 1 ? (a * a) / 2 : a - 0.5 - (out * out) / 3
  const effort = Math.min(1, a, (7 - a) / 1.5)
  return { advance: stride * speed, effort, lane: 3.34 - 0.72 * effort }
}

type Runner = { s: number; side: number; speed: number; kit: string; t: number }
export function runners(parent: THREE.Group, track: Track, material: THREE.Material) {
  const people: Runner[] = []
  const box = new THREE.BoxGeometry()
  const kit = new THREE.InstancedMesh(box, material, capacity * 24)
  kit.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  // Keep the vertex layout stable from the first sun pass, even when
  // a runner only enters the road several kilometres into the ride.
  const colors = new THREE.InstancedBufferAttribute(new Float32Array(kit.count * 3), 3)
  kit.instanceColor = colors.setUsage(THREE.DynamicDrawUsage)
  kit.name = 'summit-runners'
  kit.userData.caster = true
  kit.frustumCulled = false
  kit.count = 0
  parent.add(kit)
  const part = new THREE.Object3D()
  const paint = new Map<string, THREE.Color>()
  const slots: string[] = []
  let first = 0,
    lastInk = -1
  const skins = ['#c9845c', '#e7a171', '#89472d', '#ffbf89']
  function pose(r: Runner) {
    const { advance, effort, lane } = runAlong(r.t, r.speed)
    const s = r.s + advance
    const p = trackAt(track, s),
      [tx, tz] = tangentAt(track, s)
    const skin = skins[Math.floor(r.s) % skins.length]
    const inkDark = '#1e273b',
      white = '#fff8e9'
    const yaw = -Math.atan2(tz, tx)
    const phase = advance * 2.83
    const hip = 0.887 + 0.07 * effort * Math.cos(2 * phase)
    const lean = -0.22 * effort
    const z0 = r.side * (lane + 0.05 * Math.sin(phase))
    function piece(x: number, y: number, d: number, w: number, h: number, l: number, colour: string, angle = 0) {
      part.position.set(p.x + x * tx - (z0 + d) * tz, p.y + y, p.z + x * tz + (z0 + d) * tx)
      part.rotation.set(0, yaw, angle)
      part.scale.set(w, h, l)
      part.updateMatrix()
      kit.setMatrixAt(kit.count, part.matrix)
      const i = kit.count++
      if (slots[i] !== colour) {
        slots[i] = colour
        let ink = paint.get(colour)
        if (!ink) paint.set(colour, (ink = new THREE.Color(colour)))
        kit.setColorAt(i, ink)
        if (lastInk < 0) first = i
        lastInk = i
      }
    }
    function limb(x: number, y: number, d: number, l: number, w: number, angle: number, colour: string) {
      const dx = l * Math.sin(angle),
        dy = -l * Math.cos(angle)
      piece(x + dx / 2, y + dy / 2, d, w, l + 0.055, w, colour, angle)
      return [x + dx, y + dy]
    }
    const f = 0.17 * effort
    piece(0.5 * f, hip + 0.25, 0, 0.276, 0.6, 0.388, r.kit, lean)
    piece(0.46 * f, hip + 0.19, 0, 0.28, 0.085, 0.393, white, lean)
    piece(f, hip + 0.593, 0, 0.15, 0.19, 0.16, skin)
    piece(f + 0.02, hip + 0.76, 0, 0.25, 0.28, 0.24, skin)
    piece(f - 0.065, hip + 0.8, 0, 0.122, 0.22, 0.259, inkDark)
    piece(f + 0.132, hip + 0.795, 0, 0.044, 0.068, 0.258, inkDark)
    piece(f + 0.08, hip + 0.903, 0, 0.39, 0.083, 0.281, r.kit)
    for (const dir of [-1, 1]) {
      const cycle = dir * Math.sin(phase)
      const thigh = effort * (0.25 + 0.84 * cycle)
      const [kx, ky] = limb(0, hip, 0.098 * dir, 0.424, 0.15, thigh, inkDark)
      const shin = thigh - effort * (0.62 + 0.54 * Math.max(0, -dir * Math.cos(phase)))
      const [ax, ay] = limb(kx, ky, 0.098 * dir, 0.404, 0.102, shin, skin)
      piece(ax + 0.055, Math.max(0.052, ay), 0.098 * dir, 0.258, 0.108, 0.139, white, shin * 0.28)
      const angle = effort * (-0.28 - 0.9 * cycle)
      const [ex, ey] = limb(0.81 * f, hip + 0.46, 0.244 * dir, 0.313, 0.114, angle, r.kit)
      const salute = dir === -r.side ? 0.6 * Math.sin(phase * 0.5) + 0.74 : 0
      const [hx, hy] = limb(ex, ey, 0.247 * dir, 0.293, 0.096, angle + 1.6 + salute, skin)
      piece(hx, hy, 0.247 * dir, 0.117, 0.13, 0.115, skin)
    }
  }
  let last = Infinity
  return {
    add(s: number, side: number, speed: number, kit: string) {
      people.push({ s, side, speed, kit, t: 0 })
    },
    update(m: number, dt: number) {
      kit.count = 0
      lastInk = -1
      const seek = Math.abs(m - last) > 15
      last = m
      for (const r of people) {
        const gap = r.s - m
        if (gap > 65 || gap < -46) continue
        if (seek || gap > 12) r.t = THREE.MathUtils.clamp((11 - gap) / 5, 0, 7)
        else if (gap < 11) r.t = Math.min(7, r.t + dt)
        if (kit.count < capacity * 24) pose(r)
      }
      kit.visible = kit.count > 0
      if (!kit.visible) return
      dirtyInstances(kit.instanceMatrix, 0, kit.count)
      if (lastInk >= 0) dirtyInstances(colors, first, lastInk - first + 1)
    },
    dispose() {
      box.dispose()
    },
  }
}

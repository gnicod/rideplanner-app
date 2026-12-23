import type { CompiledRoad } from '../shared/open-world/world-map'
import { districtWaterAt } from '../shared/open-world/worlds/districts'
import type { OpenWorldApi } from './open-world-landscape'
import { inTorrent } from './alpine-stream'
import { inBeck } from './yorkshire-beck'
import type { LandscapeStyle } from './landscape-style'

type Api = Pick<OpenWorldApi, 'w' | 'H' | 'prop'>

// One sample owns a whole panel. Use independent road indices so a tile
// arriving first, changing the route, or rejecting an occupied panel
// cannot change the run of fence, position of a gate or location of a span.
export function fieldBoundary(
  { w, H, prop }: Api,
  style: LandscapeStyle,
  road: CompiledRoad,
  i: number,
  side: number,
  dx: number,
  dz: number,
  rock: string,
  reserved: (x: number, z: number) => boolean,
) {
  const { track: t, def } = road
  const phase = i + def.id.charCodeAt(0) * 13 + def.id.length * 17
  const bay = phase % 149
  const candidate = phase % 67 === 7
  if ((!candidate && bay > 6) || def.bridge || i < 9 || i >= t.n - 9) return false
  const half = def.half ?? 3.2
  const r = (half + 3.68) * side
  const x = t.x[i] - dz * r,
    z = t.z[i] + dx * r
  if (reserved(x, z) || w.def.places.some((p) => Math.abs(p.x - x) < 33 && Math.abs(p.z - z) < 33)) return false
  const y = H(x, z)
  const drop = t.y[i] - H(x - side * dz * 4, z + side * dx * 4)
  // Fit a headwall only on the downhill side of an embankment. Leave
  // broad flat plains, shorelines and the real stream bridges alone.
  if (candidate) {
    if (drop < 0.91 || drop > 6.8 || y > t.y[i] + 0.13 || y < t.y[i] - 1.13) return false
  } else if (side !== (Math.floor(phase / 149) % 2 ? 1 : -1) || Math.abs(y - t.y[i]) > 0.64) return false
  const length = candidate ? 4 : 2
  const start = H(x - dx * length, z - dz * length)
  const end = H(x + dx * length, z + dz * length)
  const grade = (end - start) / (2 * length)
  if (Math.abs(grade) > 0.14 || Math.abs(start + end - 2 * y) > 0.39) return false
  for (const u of [-length, 0, length]) {
    const a = x + dx * u,
      b = z + dz * u
    const near = w.roadNear(a, b)
    if (
      near.id !== def.id ||
      near.d < half + 1.53 ||
      H(a, b) < districtWaterAt(w.def, a, b) + 0.25 ||
      (u && reserved(a, b)) ||
      (w.def.id === 'alps' && inTorrent(a, b)) ||
      (w.def.id === 'dales' && inBeck(a, b))
    )
      return false
  }
  const yaw = Math.atan2(-dz, dx)
  if (candidate) {
    const slope = Math.atan2(t.y[i + 1] - t.y[i - 1], t.s[i + 1] - t.s[i - 1])
    prop('culvert', x, Math.min(t.y[i], y + 0.12) - 0.07, z, 1, 1, 1, rock, yaw, slope)
  } else {
    const stone = drop > 0.72 || style.span === 'dressed' || style.span === 'rubble'
    const gate = !stone && bay === 3 && style.rail !== 'bambooRail' && Math.abs(grade) < 0.055
    const span = Math.hypot(1, grade)
    prop(
      stone ? 'stone-bank' : gate ? 'field-gate' : 'rail',
      x,
      (start + end) * 0.5 - 0.07,
      z,
      stone || gate ? span : 0.5 * span,
      stone ? 0.89 : 0.91,
      1,
      stone ? rock : '#' + style.bark,
      yaw,
      Math.atan(grade),
    )
  }
  return true
}

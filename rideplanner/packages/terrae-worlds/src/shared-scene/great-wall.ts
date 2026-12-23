import { WALL_RIDGES } from '../shared/open-world/worlds/highlands'
import { model, type Point } from './frontier-models'
import type { OpenWorldApi } from './open-world-landscape'

type Ridge = typeof WALL_RIDGES[number]

export function besideWall(x: number, z: number) {
  return WALL_RIDGES.some(ridge => {
    const s = ridge.alongX ? x : z
    const u = ridge.alongX ? z : x
    return s > ridge.start - 30 && s < ridge.end + 30 && Math.abs(u - ridge.axis(s)) < 34
  })
}

// The inner and outer edges share each join. Keep the stones vertical
// on steep pitches, using the rendered ground for the base of every course.
export function greatWall(ridge: Ridge, { prop, H }: Pick<OpenWorldApi, 'prop' | 'H'>,
  from = 0, to = Infinity, distant = false) {
  const { tri, finish } = model()
  const at = (s: number) => ridge.alongX ? [s, ridge.axis(s)] : [ridge.axis(s), s]
  const n = Math.ceil((ridge.end - ridge.start) / ridge.step)
  function station(i: number) {
    const s = ridge.start + i / n * (ridge.end - ridge.start)
    const [x, z] = at(s)
    const [xa, za] = at(s - 4)
    const [xb, zb] = at(s + 4)
    const yaw = Math.atan2(za - zb, xb - xa)
    const y = H(x, z)
    if (!distant && (from === 0 || i > from) && ((i % ridge.tower === 0 && n - i > 2) || i === n)) {
      const k = ridge.alongX ? 1.16 : 1.75
      prop('watchtower', x, y, z, k, k, k, '#ffffff', yaw)
    }
    return { x, y, z, nx: Math.sin(yaw), nz: Math.cos(yaw) }
  }
  let a = station(from)
  for (let j = from + 1; j <= Math.min(n, to); j++) {
    const b = station(j)
    const point = (fraction: number, u: number, v: number): Point => {
      const t = 1 - fraction
      return [t * (a.x + u * a.nx) + fraction * (b.x + u * b.nx),
        t * a.y + fraction * b.y + v, t * (a.z + u * a.nz) + fraction * (b.z + u * b.nz)]
    }
    function course(u: number, half: number, bottom: number, top: number, ink: string, from = 0, to = 1) {
      const p = (t: number, d: number, h: number) => point(t, u + half * d, h)
      function quad(a: Point, b: Point, c: Point, d: Point) {
        tri(a, b, c, ink)
        tri(a, c, d, ink)
      }
      quad(p(from,-1,bottom), p(from,-1,top), p(to,-1,top), p(to,-1,bottom))
      quad(p(from,1,bottom), p(to,1,bottom), p(to,1,top), p(from,1,top))
      quad(p(from,-1,top), p(from,1,top), p(to,1,top), p(to,-1,top))
      if (from > 0) {
        quad(p(from,-1,bottom), p(from,1,bottom), p(from,1,top), p(from,-1,top))
        quad(p(to,-1,bottom), p(to,-1,top), p(to,1,top), p(to,1,bottom))
      }
    }
    course(0, 4.7, -21, 3.9, '#947664')
    // At distance a merlon is smaller than a pixel. Preserve the footing
    // and every bend, with one continuous cap at the average skyline.
    if (distant) {
      course(0, 4.56, 3.9, 12.63, j % 3 ? '#f3c58a' : '#ebb879')
      a = b
      continue
    }
    course(0, 4.4, 3.9, 10.1, j % 3 ? '#f3c58a' : '#ebb879')
    course(0, 4.56, 10.1, 10.73, '#ac7657')
    for (const sign of [-1, 1]) {
      course(sign * 3.98, .58, 10.73, 11.84, '#efcb98')
      for (let i = 0; i < 4; i++) course(sign * 3.98, .58, 11.84, 13.16, '#ebc597', (i + .2) / 4, (i + .8) / 4)
    }
    a = b
  }
  return finish()
}

// Split on whole stations. Both versions use the identical terrain sampler
// and only the detailed pass places the tower at a shared boundary.
export function wallSections(ridge: Ridge, api: Pick<OpenWorldApi, 'prop' | 'H'>) {
  const count = Math.ceil((ridge.end - ridge.start) / ridge.step)
  const span = 32
  const sections = []
  for (let start = 0; start < count; start += span) {
    const near = greatWall(ridge, api, start, start + span)
    const far = greatWall(ridge, api, start, start + span, true)
    near.computeBoundingBox()
    sections.push({ near, far })
  }
  return sections
}

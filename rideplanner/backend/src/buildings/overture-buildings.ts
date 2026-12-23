import { VectorTile } from '@mapbox/vector-tile'
import Pbf from 'pbf'

/**
 * Overture Maps buildings for the 3D world where OpenStreetMap has none (pure parts): which z14
 * tiles a route corridor needs, and each tile's footprints that did NOT come from OSM (Microsoft,
 * Google Open Buildings, Esri... ML footprints). Overture's own conflation only adds those where
 * no OSM building overlaps; we also drop any whose centre falls in an OSM footprint's box.
 *
 * Licence: the Overture buildings theme is ODbL-1.0 (it contains OSM); its ML sources are
 * CDLA-Permissive 2.0 (Microsoft) and CC BY 4.0 / ODbL (Google Open Buildings).
 */

type LngLat = [number, number]

export const OVERTURE_CREDIT = '© OpenStreetMap contributors, Overture Maps Foundation (ODbL)'
export const OVERTURE_ZOOM = 14

export interface MlBuilding {
  /** Outer ring, [lng, lat] rounded to 1e-6 (about 0.1 m), not closed */
  ring: LngLat[]
  /** Height in metres and floors when the source has them */
  h?: number
  floors?: number
  /** Where the footprint comes from (Overture @geometry_source), e.g. "Microsoft ML Buildings" */
  src: string
}

export function tileOf(lng: number, lat: number, z = OVERTURE_ZOOM): [number, number] {
  const n = 2 ** z
  const x = Math.floor(((lng + 180) / 360) * n)
  const s = Math.max(-85.05, Math.min(85.05, lat))
  const y = Math.floor(((1 - Math.asinh(Math.tan((s * Math.PI) / 180)) / Math.PI) / 2) * n)
  return [Math.min(n - 1, Math.max(0, x)), Math.min(n - 1, Math.max(0, y))]
}

const R = 6_371_000
const toRad = Math.PI / 180

/** The z14 tiles within `corridorM` of a line (probed every 100 m along and across it) */
export function tilesForCorridor(line: LngLat[], corridorM: number, z = OVERTURE_ZOOM): Array<[number, number]> {
  const seen = new Map<string, [number, number]>()
  const add = (lng: number, lat: number) => {
    const t = tileOf(lng, lat, z)
    seen.set(`${t[0]}/${t[1]}`, t)
  }
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]]
    const kx = R * toRad * Math.cos(a[1] * toRad)
    const ky = R * toRad
    const dx = (b[0] - a[0]) * kx
    const dy = (b[1] - a[1]) * ky
    const len = Math.hypot(dx, dy)
    const steps = Math.max(1, Math.ceil(len / 100))
    const nx = len > 0 ? -dy / len : 0
    const ny = len > 0 ? dx / len : 1
    for (let k = 0; k <= steps; k++) {
      const t = k / steps
      const lng = a[0] + (b[0] - a[0]) * t
      const lat = a[1] + (b[1] - a[1]) * t
      for (let o = -corridorM; o <= corridorM; o += Math.min(250, corridorM))
        add(lng + (nx * o) / kx, lat + (ny * o) / ky)
    }
  }
  return [...seen.values()]
}

/** Distance from a point to the line, metres (local flat approximation) */
export function distToLine(line: LngLat[], p: LngLat): number {
  const kx = R * toRad * Math.cos(p[1] * toRad)
  const ky = R * toRad
  let best = Infinity
  for (let i = 0; i + 1 < line.length; i++) {
    const ax = (line[i][0] - p[0]) * kx
    const ay = (line[i][1] - p[1]) * ky
    const bx = (line[i + 1][0] - p[0]) * kx
    const by = (line[i + 1][1] - p[1]) * ky
    const dx = bx - ax
    const dy = by - ay
    const l2 = dx * dx + dy * dy
    const t = l2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy))
  }
  return best
}

const round6 = (v: number) => Math.round(v * 1e6) / 1e6

/** The non-OSM footprints of one decoded z14 tile, within `corridorM` of the line */
export function mlBuildingsOfTile(
  buf: Buffer,
  z: number,
  x: number,
  y: number,
  line: LngLat[],
  corridorM: number,
): MlBuilding[] {
  const layer = new VectorTile(new Pbf(buf)).layers.building
  if (!layer) return []
  const osmBoxes: Array<[number, number, number, number]> = []
  const candidates: Array<{ ring: LngLat[]; props: Record<string, unknown> }> = []
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i)
    const props = f.properties as Record<string, unknown>
    if (props.is_underground === true) continue
    const gj = f.toGeoJSON(x, y, z).geometry
    const polys =
      gj.type === 'Polygon' ? [gj.coordinates] : gj.type === 'MultiPolygon' ? gj.coordinates : ([] as number[][][][])
    for (const poly of polys) {
      const ring = (poly[0] ?? []) as number[][]
      if (ring.length < 4) continue
      if (props['@geometry_source'] === 'OpenStreetMap') {
        let w = 180
        let s = 90
        let e = -180
        let n = -90
        for (const [a, b] of ring) {
          w = Math.min(w, a)
          e = Math.max(e, a)
          s = Math.min(s, b)
          n = Math.max(n, b)
        }
        osmBoxes.push([w, s, e, n])
      } else {
        const pts = ring.map(([a, b]) => [round6(a), round6(b)] as LngLat)
        // Open the ring (a closing vertex may repeat the first one, once or twice)
        while (pts.length > 3 && pts[pts.length - 1][0] === pts[0][0] && pts[pts.length - 1][1] === pts[0][1]) pts.pop()
        candidates.push({ ring: pts, props })
      }
    }
  }
  const out: MlBuilding[] = []
  for (const c of candidates) {
    let cx = 0
    let cy = 0
    for (const [a, b] of c.ring) {
      cx += a
      cy += b
    }
    cx /= c.ring.length
    cy /= c.ring.length
    if (osmBoxes.some(([w, s, e, n]) => cx >= w && cx <= e && cy >= s && cy <= n)) continue
    if (distToLine(line, [cx, cy]) > corridorM) continue
    const src = c.props['@geometry_source']
    const b: MlBuilding = { ring: c.ring, src: typeof src === 'string' ? src : 'unknown' }
    const h = Number(c.props.height)
    const fl = Number(c.props.num_floors)
    if (Number.isFinite(h) && h > 0) b.h = Math.round(h * 10) / 10
    if (Number.isFinite(fl) && fl > 0) b.floors = fl
    out.push(b)
  }
  return out
}

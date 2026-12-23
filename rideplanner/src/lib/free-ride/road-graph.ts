// The free ride's road graph (the Ride app: pick a start, ride any road): z13 tiles of bikeable
// OSM roads from GET /v1/world/roads, joined by OSM node id so junctions are exact across tile
// edges. A tile's answer holds every way with a node inside the tile (whole), so once the tile
// of a node is in, every road through that node is known.

/** One tile as the backend answers it (backend/src/pois/world-roads-query.ts RoadsGraph): the world engine's type since E8d */
import type { RoadsTile } from '@terrae/engine/core'
export type { RoadsTile }

export interface Way {
  id: number
  /** Graph node indexes, in way order */
  nodes: number[]
  /** highway=* */
  k: string
  name?: string
  ref?: string
  surface?: string
  /** For a bike: 1 forward only, -1 backward only, 0 both */
  ow: 1 | -1 | 0
  roundabout: boolean
}

export const ROADS_ZOOM = 13

export type TileKey = string

/** The z13 tile holding a point */
export function tileAt(lng: number, lat: number, z = ROADS_ZOOM): { x: number; y: number; key: TileKey } {
  const n = 2 ** z
  const x = Math.min(n - 1, Math.max(0, Math.floor(((lng + 180) / 360) * n)))
  const r = (lat * Math.PI) / 180
  const y = Math.min(n - 1, Math.max(0, Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)))
  return { x, y, key: `${x}/${y}` }
}

/** Metres between two points (equirectangular: fine at road scale) */
export function metresBetween(aLng: number, aLat: number, bLng: number, bLat: number): number {
  const k = Math.cos(((aLat + bLat) / 2) * (Math.PI / 180))
  const dx = (bLng - aLng) * k * 111_320
  const dy = (bLat - aLat) * 110_540
  return Math.hypot(dx, dy)
}

/** Compass bearing from a to b, degrees 0..360 */
export function bearingDeg(aLng: number, aLat: number, bLng: number, bLat: number): number {
  const k = Math.cos(((aLat + bLat) / 2) * (Math.PI / 180))
  const deg = (Math.atan2((bLng - aLng) * k, bLat - aLat) * 180) / Math.PI
  return (deg + 360) % 360
}

/** Signed turn from bearing a to bearing b, degrees -180..180 (right positive) */
export function turnDeg(a: number, b: number): number {
  return ((((b - a) % 360) + 540) % 360) - 180
}

export class RoadGraph {
  readonly lng: number[] = []
  readonly lat: number[] = []
  readonly ways: Way[] = []
  /** Graph node -> [way index, position in the way] for every way through it */
  readonly at = new Map<number, Array<[number, number]>>()
  private readonly byOsm = new Map<number, number>()
  private readonly wayIds = new Set<number>()
  private readonly tiles = new Set<TileKey>()

  hasTile(key: TileKey): boolean {
    return this.tiles.has(key)
  }

  get tileCount(): number {
    return this.tiles.size
  }

  addTile(t: RoadsTile): void {
    const key = `${t.x}/${t.y}`
    if (this.tiles.has(key)) return
    this.tiles.add(key)
    const local: number[] = new Array(t.ids.length)
    for (let i = 0; i < t.ids.length; i++) {
      const osm = t.ids[i]
      let g = this.byOsm.get(osm)
      if (g === undefined) {
        g = this.lng.length
        this.byOsm.set(osm, g)
        this.lng.push(t.c[2 * i] / 1e6)
        this.lat.push(t.c[2 * i + 1] / 1e6)
      }
      local[i] = g
    }
    for (const w of t.ways) {
      if (this.wayIds.has(w.id) || w.n.length < 2) continue
      this.wayIds.add(w.id)
      const wi = this.ways.length
      const nodes = w.n.map((i) => local[i])
      this.ways.push({ id: w.id, nodes, k: w.k, name: w.name, ref: w.ref, surface: w.surface, ow: w.ow ?? 0, roundabout: w.rb === 1 })
      nodes.forEach((g, pos) => {
        const list = this.at.get(g)
        if (list) list.push([wi, pos])
        else this.at.set(g, [[wi, pos]])
      })
    }
  }

  /** May a bike ride way `w` in direction `d` (+1 along the way's node order, -1 against)? */
  allowed(w: number, d: 1 | -1): boolean {
    const ow = this.ways[w].ow
    return ow === 0 || ow === d
  }

  /**
   * The nearest point on a road within `maxM`, preferring roads over tracks and cycle paths
   * when one is nearly as close: the way, the segment's first position and the point
   */
  nearest(lng: number, lat: number, maxM = 600): { w: number; pos: number; lng: number; lat: number; m: number } | null {
    let best: { w: number; pos: number; lng: number; lat: number; m: number; score: number } | null = null
    const k = Math.cos(lat * (Math.PI / 180)) * 111_320
    for (let w = 0; w < this.ways.length; w++) {
      const way = this.ways[w]
      const minor = way.k === 'track' || way.k === 'cycleway'
      for (let p = 0; p + 1 < way.nodes.length; p++) {
        const a = way.nodes[p]
        const b = way.nodes[p + 1]
        const ax = (this.lng[a] - lng) * k
        const ay = (this.lat[a] - lat) * 110_540
        const bx = (this.lng[b] - lng) * k
        const by = (this.lat[b] - lat) * 110_540
        const dx = bx - ax
        const dy = by - ay
        const len2 = dx * dx + dy * dy
        const t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0
        const m = Math.hypot(ax + t * dx, ay + t * dy)
        if (m > maxM) continue
        const score = m + (minor ? 60 : 0)
        if (!best || score < best.score) {
          best = { w, pos: p, lng: this.lng[a] + t * (this.lng[b] - this.lng[a]), lat: this.lat[a] + t * (this.lat[b] - this.lat[a]), m, score }
        }
      }
    }
    return best ? { w: best.w, pos: best.pos, lng: best.lng, lat: best.lat, m: best.m } : null
  }
}

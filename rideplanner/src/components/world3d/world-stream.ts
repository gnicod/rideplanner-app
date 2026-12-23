// The streaming world's loop: which chunks to build around the rider (chunk-plan.ts), their
// tiles fetched ahead, one chunk built at a time in small slices of the frame, revealed to the
// GPU a few meshes per frame, chunks behind freed; and the far layer (the horizon's ground and
// open sea) redrawn around the chunks that are live.

import type { RouteWorld, StreamStats } from '../../../packages/terrae-cycling'
import * as THREE from 'three'
import {
  farDraw, farPatches, smoothstep, buildChunk, colorize, REGION_MARGIN_M, SEA_CELL_M, SEA_NEAR_M,
  type ChunkContent, type WorldEnv, buildCityBlocks, CITY_BEHIND_HOUSES, CITY_FREE, CITY_SKIP,
  type CityEnv, type CityFarResult,
} from '@terrae/engine/scene'
import { engineDebug, type RoutePoint, tileFor, type TileId } from '@terrae/engine/core'
import {
  localProjection, type LocalProjection, buildTrack, trackAt, DistanceField, RouteIndex,
  CORRIDOR_HALF_WIDTH_M, mergeRepeatedPasses, type LegMerge, ChunkOwners, chunkRanges, keptChunks,
  requiredChunks, startChunks, type StreamPlan, FAR_REACH_M, DEM_FAR_ZOOM, MAX_DEM_FAR_TILES,
  tilesAlong, tileToLngLat, pause, Slicer, type SliceStats, type Steps, keepProfileBefore,
  type SplicedRoute,
} from '@terrae/engine/routes'
import { climbSummits, routeLoops } from '@terrae/engine/landscape'
import { DEM_HORIZON_ZOOM, DEM_PEAK_ZOOM, MAX_DEM_HORIZON_TILES, horizonGrid, horizonPlan, patchGrid, peakPlan, pickPeaks } from '@terrae/engine/environment'
import { chunkTiles, type ChunkTiles, type LoadProgress } from '@terrae/engine/sources'

export type { RouteWorld, BuildRecord, StreamStats } from '../../../packages/terrae-cycling'

/**
 * The whole route as the world's road (resampled, its profile cleaned once for the world, the
 * HUD and the trainer), repeated passes merged, its index and distance field, cut into chunks
 */
export function prepareRoute(points: readonly RoutePoint[], { maxM, network }: { maxM?: number; network?: boolean } = {}): RouteWorld | null {
  const t0 = performance.now()
  if (points.length < 2) return null
  const proj = localProjection(points[0].lng, points[0].lat)
  const track = buildTrack(points, proj, network ? { profiled: true, cornerM: 0 } : { maxM })
  if (!track) return null
  // A road ridden twice (out and back, a descent of the climb) is one road: later passes move onto earlier ones
  const legs: LegMerge = network ? { w: new Float32Array(track.n), master: new Float64Array(track.n).fill(NaN), dir: new Int8Array(track.n), any: false } : mergeRepeatedPasses(track)
  const index = new RouteIndex(track)
  const field = new DistanceField(track, CORRIDOR_HALF_WIDTH_M + 300)
  const ranges = chunkRanges(track.total)
  const owners = new ChunkOwners(track, ranges, undefined, undefined, undefined, legs.w)
  const step = track.s[1] - track.s[0]
  const plan: StreamPlan = { ranges, owners, at: (s) => { const i = Math.max(0, Math.min(track.n - 1, Math.round(s / step))); return { x: track.x[i], z: track.z[i] } } }
  const summits = climbSummits(track.s, track.y, track.n)
  const loops = routeLoops(track)
  return { proj, track, legs, index, field, owners, ranges, plan, summits, loops, prepMs: performance.now() - t0 }
}

/** A route swapped ahead (route-splice.ts data) as the world's RouteWorld, on the same projection */
export function routeFromSplice(proj: LocalProjection, sp: SplicedRoute): RouteWorld {
  const t0 = performance.now()
  const track = sp.track
  const step = track.s[1] - track.s[0]
  const owners = ChunkOwners.fromData(sp.owners, sp.ranges)
  const plan: StreamPlan = { ranges: sp.ranges, owners, at: (s) => { const i = Math.max(0, Math.min(track.n - 1, Math.round(s / step))); return { x: track.x[i], z: track.z[i] } } }
  return { proj, track, legs: sp.legs, index: new RouteIndex(track), field: DistanceField.fromData(sp.field), owners, ranges: sp.ranges, plan, summits: sp.summits, loops: sp.loops, prepMs: sp.ms + performance.now() - t0 }
}

/**
 * A swap applied to the world's live handles, in place: `route` and its `track` stay the same
 * objects (every holder reads the new road), the env's route fields are re-pointed. Returns the route
 */
export function applySplicedRoute(route: RouteWorld, env: Pick<WorldEnv, 'track' | 'legs' | 'index' | 'field' | 'owners' | 'ranges' | 'summits' | 'routeLoops'>, sp: SplicedRoute): RouteWorld {
  const next = routeFromSplice(route.proj, sp)
  const track = route.track
  Object.assign(track, next.track)
  // The live road before the junction keeps its heights for good (fine-profile.ts); the new road profiles as it builds
  keepProfileBefore(track, sp.keepS)
  Object.assign(route, { ...next, track })
  Object.assign(env, { track, legs: route.legs, index: route.index, field: route.field, owners: route.owners, ranges: route.ranges, summits: route.summits, routeLoops: route.loops })
  return route
}

/** A chunk's region box grown to its map tiles' squares (local metres) */
export function readBox(b: { minX: number; minZ: number; maxX: number; maxZ: number }, mvt: readonly TileId[], proj: LocalProjection): { minX: number; minZ: number; maxX: number; maxZ: number } {
  const out = { ...b }
  for (const t of mvt) {
    for (const [px, py] of [[0, 0], [1, 1]]) {
      const [x, z] = proj.toLocal(...tileToLngLat(t, px, py, 1))
      out.minX = Math.min(out.minX, x)
      out.maxX = Math.max(out.maxX, x)
      out.minZ = Math.min(out.minZ, z)
      out.maxZ = Math.max(out.maxZ, z)
    }
  }
  return out
}

/** Tiles of this many chunks (in build order) are fetched ahead of the build */
const FETCH_AHEAD = 2
/** GPU bytes revealed per frame (a finished chunk's meshes go to the GPU over a few frames) */
const REVEAL_BYTES = 1.5 * 1024 * 1024
/** The far layer's ground step (metres, on a grid fixed to the route's start), by terrain density */
export function farStep(density: number): number {
  return Math.max(160, Math.round(360 / Math.sqrt(Math.max(1, density)) / 20) * 20)
}

export interface StreamHooks {
  /** A chunk is fully built (its group is in the scene, revealed over the next frames) */
  onLive(c: ChunkContent): void
  /** A chunk is about to be freed */
  onFree(c: ChunkContent): void
  /** The far layer was rebuilt: swap the old for the new */
  onFar(layer: FarLayer): void
  /** Loading the ground around the rider (fetching, building) */
  onProgress?(p: LoadProgress): void
}

export interface FarLayer {
  prepareDraw?: (camera: THREE.Camera) => void
  group: THREE.Group
  /** Review: the summits that got a finer patch (altitude, distance) */
  peaks?: string[]
  /** Review: the distant cities' blocks drawn, dropped over the cap, and their build work (ms) */
  city?: { count: number; dropped: number; ms: number }
  repaint(): void
  dispose(): void
}

export class WorldStream {
  readonly live = new Map<number, ChunkContent>()
  readonly stats: StreamStats = { builds: [], maxPieceMs: 0, overPieces: 0, maxTickMs: 0, maxRevealMs: 0, maxLiveMs: 0, maxFreeMs: 0, farBuilds: 0, farMaxPieceMs: 0, freed: 0, swaps: 0, swapRebuilt: 0, maxSwapMs: 0 }
  private readonly env: WorldEnv
  private route: RouteWorld
  private readonly parent: THREE.Object3D
  private readonly hooks: StreamHooks
  private readonly fetches = new Map<number, { ctrl: AbortController; tiles: ChunkTiles; done: boolean; progress: number; total: number }>()
  private building: { k: number; slicer: Slicer<ChunkContent>; t0: number } | null = null
  private reveals: Array<{ c: ChunkContent; items: THREE.Object3D[]; replaces?: ChunkContent }> = []
  /**
   * Chunks of the road before a swap that the new road changed: still drawn (and the rider may
   * ride on them) until their rebuild is revealed, then freed in the same frame
   */
  private stale = new Map<number, ChunkContent>()
  private swapT0: number | null = null
  private want: number[] = []
  private keep = new Set<number>()
  private at = -Infinity
  private farDirty = false
  private far: { slicer: Slicer<FarLayer>; live: string } | null = null
  private farLive = ''
  private farCtrl: AbortController | null = null
  private disposed = false
  private failures = new Map<number, number>()
  /** Start set for the loading screen */
  private startSet: number[] = []

  constructor(env: WorldEnv, route: RouteWorld, parent: THREE.Object3D, hooks: StreamHooks) {
    this.env = env
    this.route = route
    this.parent = parent
    this.hooks = hooks
  }

  /** The rider is at metres s: plan again when it moved (or `force`) */
  setRider(s: number, force = false): void {
    if (!force && Math.abs(s - this.at) < 120) return
    this.at = s
    this.want = requiredChunks(this.route.plan, s)
    this.keep = keptChunks(this.route.plan, s)
    this.startSet = startChunks(this.route.plan, s)
    for (const k of [...this.live.keys()]) if (!this.keep.has(k)) this.free(k)
    for (const [k, c] of [...this.stale]) if (!this.keep.has(k)) this.freeStale(c)
    // Fetches and builds nobody needs any more stop
    for (const [k, f] of this.fetches) {
      if (this.keep.has(k)) continue
      f.ctrl.abort()
      this.fetches.delete(k)
      this.env.tiles.release(k)
    }
    if (this.building && !this.keep.has(this.building.k)) {
      this.building.slicer.cancel()
      this.env.tiles.release(this.building.k)
      this.building = null
    }
  }

  private free(k: number): void {
    const c = this.live.get(k)
    if (!c) return
    const t0 = performance.now()
    this.hooks.onFree(c)
    this.reveals = this.reveals.filter((r) => r.c !== c)
    c.dispose()
    this.live.delete(k)
    this.env.tiles.release(k)
    this.stats.freed++
    this.farDirty = true
    this.stats.maxFreeMs = Math.max(this.stats.maxFreeMs, performance.now() - t0)
  }

  private freeStale(c: ChunkContent): void {
    if (this.stale.get(c.k) === c) this.stale.delete(c.k)
    this.hooks.onFree(c)
    c.dispose()
    this.stats.freed++
    this.farDirty = true
    if (!this.stale.size && this.swapT0 !== null) {
      this.stats.maxSwapMs = Math.max(this.stats.maxSwapMs, performance.now() - this.swapT0)
      this.swapT0 = null
    }
  }

  /**
   * The road changed ahead (`route` is the swapped RouteWorld; the caller re-pointed the env): the
   * `stale` chunks are built again, the old ones drawn until each replacement is revealed
   */
  swap(route: RouteWorld, stale: readonly number[]): void {
    this.route = route
    this.stats.swaps++
    this.swapT0 = performance.now()
    for (const k of stale) {
      const f = this.fetches.get(k)
      if (f) {
        f.ctrl.abort()
        this.fetches.delete(k)
        this.env.tiles.release(k)
      }
      if (this.building?.k === k) {
        this.building.slicer.cancel()
        this.env.tiles.release(k)
        this.building = null
      }
      // A chunk still revealing: shown at once (it is replaced soon anyway)
      for (const r of this.reveals) {
        if (r.c.k !== k) continue
        for (const o of r.items) r.c.group.add(o)
        r.items.length = 0
        if (r.replaces) this.freeStale(r.replaces)
      }
      this.reveals = this.reveals.filter((r) => r.items.length > 0)
      const c = this.live.get(k)
      if (c) {
        this.live.delete(k)
        const older = this.stale.get(k)
        if (older) this.freeStale(older)
        this.stale.set(k, c)
      }
      this.failures.delete(k)
    }
    if (!this.stale.size) this.swapT0 = null
    this.farDirty = true
    this.setRider(this.at, true)
  }

  /** Something the far layer draws changed (the distant cities' data came): build it again */
  refreshFar(): void {
    this.farDirty = true
  }

  /** The ground the cameras see first around the rider is built */
  ready(): boolean {
    return this.startSet.length > 0 && this.startSet.every((k) => this.live.has(k) && !this.reveals.some((r) => r.c.k === k))
  }

  /** Every chunk the window wants is built and revealed */
  settled(): boolean {
    // A chunk that failed twice is given up (the far layer covers its ground): it never blocks
    return this.want.every((k) => this.live.has(k) || (this.failures.get(k) ?? 0) >= 2) && this.reveals.length === 0 && !this.building && this.stale.size === 0
  }

  /** No far-layer build running or asked for */
  farIdle(): boolean {
    return !this.far && !this.farDirty
  }

  /** Chunk k is live (the rider may ride onto it; a stale one until its rebuild is in) */
  has(k: number): boolean {
    return this.live.has(k) || this.stale.has(k)
  }

  /** Chunks drawn from the road before a swap, waiting for their rebuild */
  get staleCount(): number {
    return this.stale.size
  }

  /** Progress toward ready, for the loading screen */
  progress(): LoadProgress {
    const missing = this.startSet.filter((k) => !this.live.has(k))
    const fetching = missing.map((k) => this.fetches.get(k)).filter((f): f is NonNullable<typeof f> => !!f && !f.done)
    if (fetching.length) {
      const done = fetching.reduce((a, f) => a + f.progress, 0)
      const total = fetching.reduce((a, f) => a + f.total, 0)
      return { phase: done / Math.max(1, total) < 0.4 ? 'terrain' : 'map', done, total }
    }
    return { phase: 'build', done: this.startSet.length - missing.length, total: this.startSet.length }
  }

  private startFetch(k: number): void {
    const ctrl = new AbortController()
    const tiles = chunkTiles(this.route.track, this.route.proj, this.route.ranges[k])
    const f = { ctrl, tiles, done: false, progress: 0, total: 1 }
    this.fetches.set(k, f)
    const range = this.route.ranges[k]
    // The fine terrain near the road loads with the chunk's tiles (none on a flat or over-budget stretch)
    // and the planned fine tiles under everything the build reads: its grown ground (where it meets
    // its neighbours) and its map tiles (its side roads' whole lines), so the heights it reads never
    // depend on which chunk loaded a tile first
    const hires = this.env.hires ? this.env.hires.load([range.s0, range.s1], ctrl.signal, readBox(this.route.owners.region(k, REGION_MARGIN_M).bounds, tiles.mvt, this.route.proj)).catch(() => null) : Promise.resolve(null)
    Promise.all([this.env.tiles.ensure(k, tiles, ctrl.signal, (p) => {
      f.progress = p.done
      f.total = p.total
      if (this.startSet.includes(k)) this.hooks.onProgress?.(this.progress())
    }), hires]).then(([, h]) => {
      if (h && h.loaded > 0) this.env.tiles.calibrateHires(this.route.track, range.s0, range.s1)
      f.done = true
    }, (e) => {
      if ((e as Error).name === 'AbortError' || this.disposed) return
      // A failed fetch leaves the tiles out (the build makes do); try the chunk anyway
      f.done = true
    })
  }

  /**
   * Run streaming work for about `budgetMs` (call once per frame, after the render). Returns the
   * time spent
   */
  tick(budgetMs: number): number {
    if (this.disposed) return 0
    const t0 = performance.now()
    // Fetch ahead: the next chunks in build order
    let ahead = 0
    for (const k of this.want) {
      if (this.live.has(k) || this.building?.k === k) continue
      if (!this.fetches.has(k)) this.startFetch(k)
      if (++ahead >= FETCH_AHEAD) break
    }
    // Build: the first chunk in order whose tiles are in
    if (!this.building) {
      for (const k of this.want) {
        if (this.live.has(k)) continue
        const f = this.fetches.get(k)
        if (!f) break
        if (!f.done) {
          // The rider's own chunk first: wait for it rather than build a later one
          if (k === this.want[0]) break
          continue
        }
        if ((this.failures.get(k) ?? 0) >= 2) continue
        this.fetches.delete(k)
        const r = this.route.ranges[k]
        this.env.tiles.align(this.route.track, r.s0, r.s1)
        const slicer: Slicer<ChunkContent> = new Slicer(buildChunk(this.env, k, f.tiles, this.env.crossings), (c) => this.done(c), (e) => {
          console.error('world3d chunk', k, e)
          this.failures.set(k, (this.failures.get(k) ?? 0) + 1)
          this.building = null
          this.env.tiles.release(k)
        })
        this.building = { k, slicer, t0: performance.now() }
        break
      }
    }
    if (this.building) {
      const left = budgetMs - (performance.now() - t0)
      if (left > 0) this.building.slicer.tick(left)
    }
    // Reveal: a finished chunk's meshes go up a few per frame (their buffers upload when first drawn)
    if (this.reveals.length && performance.now() - t0 < budgetMs * 1.5) {
      const r0 = performance.now()
      const r = this.reveals[0]
      let bytes = 0
      while (r.items.length && bytes < REVEAL_BYTES) {
        const o = r.items.shift()!
        bytes += objectBytes(o)
        r.c.group.add(o)
      }
      if (!r.items.length) {
        this.reveals.shift()
        // A rebuild after a swap: the old chunk goes in the frame its replacement is complete
        if (r.replaces) this.freeStale(r.replaces)
      }
      this.stats.maxRevealMs = Math.max(this.stats.maxRevealMs, performance.now() - r0)
    }
    // The far layer: after the chunks (the horizon can wait a few frames)
    // (a stale chunk still draws its ground: the far layer keeps out of it)
    const liveKey = [...this.live.keys(), ...this.stale.keys()].sort((a, b) => a - b).join(',')
    if (liveKey !== this.farLive && !this.far && !this.building && this.reveals.length === 0 && this.env.tiles.aligned) this.farDirty = true
    if (this.farDirty && !this.far && !this.building) {
      this.farDirty = false
      this.farCtrl?.abort()
      this.farCtrl = new AbortController()
      const live = new Set([...this.live.keys(), ...this.stale.keys()])
      const slicer: Slicer<FarLayer> = new Slicer(buildFarLayer(this.env, this.route, live, this.farCtrl.signal, this.at), (layer) => {
        this.stats.farBuilds++
        this.stats.farMaxPieceMs = Math.max(this.stats.farMaxPieceMs, slicer.stats.maxMs)
        this.far = null
        this.farLive = liveKey
        this.hooks.onFar(layer)
      }, (e) => {
        this.far = null
        if ((e as Error).name !== 'AbortError') console.error('world3d far', e)
      })
      this.far = { slicer, live: liveKey }
    }
    if (this.far) {
      const left = budgetMs - (performance.now() - t0)
      if (left > 0) this.far.slicer.tick(left)
    }
    const ms = performance.now() - t0
    this.stats.maxTickMs = Math.max(this.stats.maxTickMs, ms)
    return ms
  }

  private done(c: ChunkContent): void {
    const b = this.building!
    this.building = null
    const st: SliceStats = b.slicer.stats
    this.stats.maxPieceMs = Math.max(this.stats.maxPieceMs, st.maxMs)
    this.stats.overPieces += st.over
    this.stats.builds.push({ k: c.k, wallMs: Math.round(performance.now() - b.t0), workMs: Math.round(st.totalMs), maxPieceMs: +st.maxMs.toFixed(1), maxPieceAt: st.maxAt, waitMs: Math.round(st.waitMs), top: st.top, phases: Object.fromEntries(Object.entries(c.phases).map(([k, v]) => [k, Math.round(v)])), gpuBytes: c.gpuBytes })
    if (this.stats.builds.length > 60) this.stats.builds.shift()
    // No longer wanted while it was finishing: drop it
    if (!this.keep.has(c.k)) {
      c.dispose()
      this.env.tiles.release(c.k)
      return
    }
    // The tiles stay as spares for the neighbours
    this.env.tiles.release(c.k)
    this.live.set(c.k, c)
    // The scene hook sees the whole chunk (shadow flags, textures), then its meshes go up a few per frame
    const t0 = performance.now()
    this.hooks.onLive(c)
    this.stats.maxLiveMs = Math.max(this.stats.maxLiveMs, performance.now() - t0)
    const items = [...c.group.children]
    for (const o of items) c.group.remove(o)
    this.parent.add(c.group)
    const replaces = this.stale.get(c.k)
    if (replaces) this.stats.swapRebuilt++
    this.reveals.push({ c, items, replaces })
    this.farDirty = true
    // Built before the crossings came back: they join it when they arrive
    if (c.lateZebras && this.env.crossings) {
      const add = c.lateZebras
      void this.env.crossings.then((nodes) => { if (this.live.get(c.k) === c && nodes.length) add(nodes) })
    }
    if (this.startSet.includes(c.k)) this.hooks.onProgress?.(this.progress())
  }

  /** Building, fetching, or revealing something */
  get busy(): boolean {
    return !!this.building || this.reveals.length > 0 || [...this.fetches.values()].some((f) => !f.done)
  }

  /** What the stream is doing, for the stats panel */
  describe(): string {
    const live = [...this.live.keys()].sort((a, b) => a - b)
    const fetching = [...this.fetches.entries()].filter(([, f]) => !f.done).map(([k, f]) => `${k} ${f.progress}/${f.total}`)
    const failed = [...this.failures.entries()].map(([k, n]) => `${k}×${n}`)
    return `chunks ${live.join(',') || '-'} live${this.stale.size ? ` · stale ${[...this.stale.keys()].join(',')}` : ''}${this.building ? ` · building ${this.building.k}` : ''}${this.reveals.length ? ` · revealing ${this.reveals[0].c.k}` : ''} · want ${this.want.join(',')}${fetching.length ? ` · fetching ${fetching.join(', ')}` : ''}${failed.length ? ` · failed ${failed.join(', ')}` : ''}`
  }

  dispose(): void {
    this.disposed = true
    this.building?.slicer.cancel()
    this.far?.slicer.cancel()
    this.farCtrl?.abort()
    for (const f of this.fetches.values()) f.ctrl.abort()
    this.fetches.clear()
    for (const c of this.live.values()) c.dispose()
    this.live.clear()
    for (const c of this.stale.values()) c.dispose()
    this.stale.clear()
  }
}

/** GPU bytes of one object's geometry (instances included) */
function objectBytes(o: THREE.Object3D): number {
  let b = 0
  o.traverse((x) => {
    const m = x as THREE.Mesh
    if (!m.geometry) return
    for (const a of Object.values(m.geometry.attributes)) b += (a as THREE.BufferAttribute).array.byteLength
    if (m.geometry.index) b += m.geometry.index.array.byteLength
    const im = x as THREE.InstancedMesh
    if (im.isInstancedMesh) b += im.instanceMatrix.array.byteLength
  })
  return b
}

/** Vertices of the open sea: ground under sea level - 2 m reached from the grid's edge; null when that holds fewer than 20 vertices of real sea floor (15 m deep), so a polder or an inland depression never floods */
export function openSeaFrom(h: Float32Array, nx: number, nz: number, seaY: number): Uint8Array | null {
  const wet = (q: number) => h[q] < seaY - 2
  const out = new Uint8Array(nx * nz)
  const stack: number[] = []
  for (let i = 0; i < nx; i++) for (const j of [0, nz - 1]) { const q = j * nx + i; if (wet(q) && !out[q]) { out[q] = 1; stack.push(q) } }
  for (let j = 0; j < nz; j++) for (const i of [0, nx - 1]) { const q = j * nx + i; if (wet(q) && !out[q]) { out[q] = 1; stack.push(q) } }
  let deep = 0
  while (stack.length) {
    const q = stack.pop()!
    if (h[q] < seaY - 15) deep++
    const i = q % nx
    const j = (q - i) / nx
    for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
      if (a < 0 || b < 0 || a >= nx || b >= nz) continue
      const k = b * nx + a
      if (!out[k] && wet(k)) {
        out[k] = 1
        stack.push(k)
      }
    }
  }
  return deep >= 20 ? out : null
}

/**
 * The far layer around the live chunks: the horizon's ground (a coarse grid out to 15 km,
 * sunk under the corridor where a live chunk's ground lies, open where it lies over the
 * corridor) and the open sea beyond the chunks' own. On a grid fixed to the route's start, so
 * a rebuild changes only its edges and the corridor under the chunks
 */
export function* buildFarLayer(env: WorldEnv, route: RouteWorld, live: ReadonlySet<number>, signal: AbortSignal, riderS = 0): Steps<FarLayer> {
  const { track, field, owners } = route
  const step = farStep(env.geo.terrainDensity)
  // The far DEM tiles around the live chunks (the far layer holds them while it builds)
  const far: Array<{ s0: number; s1: number }> = [...live].map((k) => route.ranges[k]).filter((r): r is NonNullable<typeof r> => !!r)
  if (!far.length) {
    const empty = new THREE.Group()
    empty.name = 'far layer'
    return {
      group: empty,
      repaint: () => {},
      dispose: () => {
        empty.removeFromParent()
      },
    }
  }
  const lo = Math.min(...far.map((r) => r.s0))
  const hi = Math.max(...far.map((r) => r.s1))
  const farTiles = tilesAlong(track, route.proj, DEM_FAR_ZOOM, FAR_REACH_M, MAX_DEM_FAR_TILES, 2000, [lo, hi])
  const FAR_USER = -1
  // The horizon ring's tiles (z8) around the same stretch, out to its reach
  const hz = env.horizonMat ? horizonPlan(env.geo) : null
  const hzTiles = hz ? tilesAlong(track, route.proj, DEM_HORIZON_ZOOM, hz.reachM, MAX_DEM_HORIZON_TILES, 5000, [lo, hi]).tiles : []
  yield env.tiles.ensure(FAR_USER, { demNear: [], demFar: [...farTiles.tiles, ...hzTiles], mvt: [], capped: farTiles.capped }, signal)
  // The bounds: the live stretch of road and the horizon around it
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity
  for (const r of far) {
    for (let s = r.s0; s <= r.s1; s += 100) {
      const p = trackAt(track, s)
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z)
    }
  }
  const x0 = Math.floor((minX - FAR_REACH_M) / step) * step
  const z0 = Math.floor((minZ - FAR_REACH_M) / step) * step
  const nx = Math.ceil((maxX + FAR_REACH_M - x0) / step) + 1
  const nz = Math.ceil((maxZ + FAR_REACH_M - z0) / step) + 1
  const pos = new Float32Array(nx * nz * 3)
  const covered = new Uint8Array(nx * nz)
  /** The DEM's own height at each vertex (before any sinking): the open sea's test below */
  const rawH = new Float32Array(nx * nz)
  const seaY = env.tiles.seaY
  let lastH = 0
  for (let j = 0; j < nz; j++) {
    if (pause(j, 2)) yield
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * step
      const z = z0 + j * step
      const d = field.at(x, z)
      const o = owners.ownerAt(x, z)
      const mine = o >= 0 && live.has(o)
      const h = env.tiles.farDemAt(x, z) ?? lastH
      lastH = h
      const q = j * nx + i
      rawH[q] = h
      pos[3 * q] = x
      // Under a live chunk's corridor the far ground sinks out of sight (the chunk's terrain is the ground there)
      let hh = mine ? h - 70 * (1 - smoothstep(1250, 1700, d)) : h
      // Under a lake or the sea the far ground sits below the surface
      const lake = env.water.levelAt(x, z)
      if (lake !== null) hh = Math.min(hh, lake - 4)
      if (hh < seaY + 0.5 && hh > seaY - 0.5) hh = seaY - 0.6
      pos[3 * q + 1] = hh
      pos[3 * q + 2] = z
      covered[q] = mine && d < 1150 ? 1 : 0
    }
  }
  const idx: number[] = []
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i
      const b = a + 1
      const c = a + nx
      const d = c + 1
      if (covered[a] && covered[b] && covered[c] && covered[d]) continue
      idx.push(a, c, b, b, c, d)
    }
  }
  yield
  const group = new THREE.Group()
  group.name = 'far layer'
  const fg = new THREE.BufferGeometry()
  fg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  fg.setIndex(idx)
  fg.computeVertexNormals()
  fg.computeBoundingSphere()
  yield
  const repaint = colorize(fg, env.groundLookAt, track.baseAlt, () => 0)
  yield
  repaint()
  const ranges: Array<ReturnType<typeof farDraw>> = []
  function* landscapeMesh(g: THREE.BufferGeometry, mat: THREE.Material): Steps<THREE.Mesh> {
    const patches = engineDebug().gpuOff ? [] : yield* farPatches(g)
    if (!patches.length) return new THREE.Mesh(g, mat)
    ranges.push(farDraw(g, patches))
    const mesh = new THREE.Mesh(g, [mat])
    // Keep full-circle probes even when the visible draw groups are empty.
    const probe = new THREE.Mesh(g, mat)
    mesh.raycast = (ray, hits) => {
      probe.matrixWorld.copy(mesh.matrixWorld)
      const first = hits.length
      probe.raycast(ray, hits)
      for (let i = first; i < hits.length; i++) hits[i].object = mesh
    }
    mesh.frustumCulled = false
    return mesh
  }
  const ring = yield* landscapeMesh(fg, env.farMat)
  ring.userData.kind = 'far'
  group.add(ring)
  yield
  // The distant cities (city-far-scene.ts) on the ground drawn here: this layer's own triangles,
  // or a live chunk's terrain under the corridor
  let city: CityFarResult | null = null
  const cityGrid = env.city?.grid()
  if (env.city && cityGrid) {
    const ce = env.city
    const x1 = x0 + (nx - 1) * step
    const z1 = z0 + (nz - 1) * step
    /** This layer's drawn height (its triangles: a c b, b c d), null off it or where a chunk holds the ground */
    const farY = (x: number, z: number): number | null => {
      const fx = (x - x0) / step
      const fz = (z - z0) / step
      if (fx < 0 || fz < 0 || fx >= nx - 1 || fz >= nz - 1) return null
      const i = Math.floor(fx)
      const j = Math.floor(fz)
      const a = j * nx + i
      if (covered[a] && covered[a + 1] && covered[a + nx] && covered[a + nx + 1]) return null
      const u = fx - i
      const v = fz - j
      const ya = pos[3 * a + 1]
      const yb = pos[3 * (a + 1) + 1]
      const yc = pos[3 * (a + nx) + 1]
      const yd = pos[3 * (a + nx + 1) + 1]
      return u + v <= 1 ? ya + u * (yb - ya) + v * (yc - ya) : yd + (1 - u) * (yc - yd) + (1 - v) * (yb - yd)
    }
    const rider = trackAt(track, Math.max(0, Math.min(track.total, riderS)))
    const styles = new Map<string, ReturnType<CityEnv['colours']>>()
    city = yield* buildCityBlocks({
      grid: cityGrid,
      tier: ce.tier,
      proj: route.proj,
      bounds: { x0, z0, x1, z1 },
      rider,
      houseCullM: ce.houseCullM,
      kindAt: (x, z, r) => {
        const d = field.at(x, z)
        // Never by our road (any pass of it), nor on its bridges' approaches
        if (d < r + 80) return CITY_SKIP
        const o = owners.ownerAt(x, z)
        if (o >= 0 && live.has(o) && d < (ce.houseReach(o) ?? 1000) + 60 + r) return CITY_BEHIND_HOUSES
        return CITY_FREE
      },
      groundAt: (x, z) => {
        if (env.water.levelAt(x, z) !== null) return null
        const far = farY(x, z)
        const o = owners.ownerAt(x, z)
        let y = far
        if (o >= 0 && live.has(o) && field.at(x, z) < 1800) {
          const g = env.groundY(x, z)
          y = far === null ? g : Math.max(g, far)
        }
        return y === null || y < seaY + 0.8 ? null : y
      },
      curveAt: (x, z) => {
        const o = owners.ownerAt(x, z)
        return o >= 0 && live.has(o) && field.at(x, z) < 1800 ? 0 : 1
      },
      // The region's houses' colours, looked up once per 2 km
      colours: (x, z, y) => {
        const key = `${Math.floor(x / 2000)}:${Math.floor(z / 2000)}`
        let st = styles.get(key)
        if (!st) styles.set(key, (st = ce.colours(x, z, y)))
        return st
      },
    }, ce.mat)
    if (city.mesh) group.add(city.mesh)
    yield
  }
  // The real horizon (horizon.ts): a polar ring around the rider out to 60-100 km, sunk under
  // this layer where it lies (the depth buffer can't part two grounds tens of km out), true beyond
  let hzGeo: THREE.BufferGeometry | null = null
  let hzRepaint: (() => void) | null = null
  let pkGeo: THREE.BufferGeometry | null = null
  let pkRepaint: (() => void) | null = null
  let peakWhere: string[] = []
  if (hz && env.horizonMat) {
    const c = trackAt(track, Math.max(0, Math.min(track.total, riderS)))
    const x1 = x0 + (nx - 1) * step
    const z1 = z0 + (nz - 1) * step
    let got = 0
    let asked = 0
    const heightAt = (x: number, z: number) => {
      asked++
      const h = env.tiles.horizonDemAt(x, z) ?? env.tiles.farDemAt(x, z)
      if (h !== null) got++
      return h
    }
    const sinkAt = (x: number, z: number) => {
      const inside = Math.min(x - x0, x1 - x, z - z0, z1 - z)
      return inside <= 0 ? 0 : 40 + 560 * smoothstep(0, 2500, inside)
    }
    const { pos: hp, idx: hi2, raw } = horizonGrid({ plan: hz, cx: c.x, cz: c.z, heightAt, sinkAt, floorY: seaY - 2 })
    yield
    // No ring when its tiles did not come (offline, tests): a flat plate at sea level would be worse than fog
    if (got > asked * 0.6) {
      // The summits standing highest over the horizon get a finer patch (z10, ~110 m), the ring sunk under it
      const pp = peakPlan(env.geo)
      // Summit search on a finer polar sampling than the ring's (1° by 2 km): ring vertices miss the tops
      const pts: Array<{ x: number; z: number; h: number }> = []
      for (let r = 16000; r <= hz.reachM; r += 2000) {
        for (let k = 0; k < 360; k++) {
          const x = c.x + Math.cos((k * Math.PI) / 180) * r
          const z = c.z + Math.sin((k * Math.PI) / 180) * r
          const h = env.tiles.horizonDemAt(x, z)
          if (h !== null) pts.push({ x, z, h })
        }
        if (pause(r / 2000, 8)) yield
      }
      const peaks = pickPeaks(pts, { x: c.x, y: c.y + 2, z: c.z }, pp.count, { minRiseM: 1200, minDistM: 16000, sepM: pp.sizeM })
      if (peaks.length) {
        const half = pp.sizeM / 2
        const want = new Map<string, TileId>()
        for (const pk of peaks) {
          const [lngA, latA] = route.proj.toLngLat(pk.x - half, pk.z - half)
          const [lngB, latB] = route.proj.toLngLat(pk.x + half, pk.z + half)
          const ta = tileFor(Math.min(lngA, lngB), Math.max(latA, latB), DEM_PEAK_ZOOM)
          const tb = tileFor(Math.max(lngA, lngB), Math.min(latA, latB), DEM_PEAK_ZOOM)
          for (let tx = ta.x; tx <= tb.x; tx++) for (let ty = ta.y; ty <= tb.y; ty++) want.set(`${tx}/${ty}`, { z: DEM_PEAK_ZOOM, x: tx, y: ty })
        }
        yield env.tiles.ensure(FAR_USER, { demNear: [], demFar: [...want.values()].slice(0, 12), mvt: [], capped: false }, signal)
        const P: number[] = []
        const I: number[] = []
        for (const pk of peaks) {
          const g = patchGrid(pk.x, pk.z, pp.sizeM, pp.stepM, (x, z) => env.tiles.farDemAt(x, z) ?? env.tiles.horizonDemAt(x, z), sinkAt, 450)
          const base = P.length / 3
          for (let k = 0; k < g.pos.length; k++) P.push(g.pos[k])
          for (let k = 0; k < g.idx.length; k++) I.push(g.idx[k] + base)
          // The ring under the patch sinks out of the depth fight
          for (let q = 0; q < raw.length; q++) {
            if (Math.abs(hp[3 * q] - pk.x) < half + 1500 && Math.abs(hp[3 * q + 2] - pk.z) < half + 1500) hp[3 * q + 1] -= 300
          }
          yield
        }
        pkGeo = new THREE.BufferGeometry()
        pkGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
        pkGeo.setIndex(I)
        pkGeo.computeVertexNormals()
        pkGeo.computeBoundingSphere()
        pkRepaint = colorize(pkGeo, env.groundLookAt, track.baseAlt, () => 0)
        pkRepaint()
        const pm = yield* landscapeMesh(pkGeo, env.horizonMat)
        pm.userData.kind = 'horizon'
        pm.name = 'peaks'
        pm.castShadow = false
        group.add(pm)
        peakWhere = peaks.map((pk) => `${Math.round(pk.h + track.baseAlt)} m at ${(Math.hypot(pk.x - c.x, pk.z - c.z) / 1000).toFixed(0)} km @${Math.round(pk.x)},${Math.round(pk.h)},${Math.round(pk.z)}`)
        pm.userData.peaks = peakWhere
      }
      hzGeo = new THREE.BufferGeometry()
      hzGeo.setAttribute('position', new THREE.BufferAttribute(hp, 3))
      hzGeo.setIndex(new THREE.BufferAttribute(hi2, 1))
      hzGeo.computeVertexNormals()
      hzGeo.computeBoundingSphere()
      yield
      hzRepaint = colorize(hzGeo, env.groundLookAt, track.baseAlt, () => 0)
      hzRepaint()
      const m = yield* landscapeMesh(hzGeo, env.horizonMat)
      m.userData.kind = 'horizon'
      m.name = 'horizon'
      m.castShadow = false
      m.receiveShadow = false
      group.add(m)
    }
  }
  yield
  // The open sea to the horizon: fixed cells not drawn by a live chunk's pieces, where the ground could be under sea level.
  // A chunk met the sea, or this layer sees it on its own (a climb over a coastal city: Tibidabo
  // over Barcelona): the DEM's sea floor reached from the layer's edge
  const farSea = env.seaSeen() ? null : openSeaFrom(rawH, nx, nz, seaY)
  let sea: THREE.BufferGeometry | null = null
  if (env.seaSeen() || farSea) {
    const P: number[] = []
    const D: number[] = []
    const S: number[] = []
    const W: number[] = []
    const I: number[] = []
    const sx0 = Math.floor((minX - FAR_REACH_M) / SEA_CELL_M) * SEA_CELL_M
    const sz0 = Math.floor((minZ - FAR_REACH_M) / SEA_CELL_M) * SEA_CELL_M
    for (let cz = sz0; cz < maxZ + FAR_REACH_M; cz += SEA_CELL_M) {
      yield
      for (let cx = sx0; cx < maxX + FAR_REACH_M; cx += SEA_CELL_M) {
        const mx = cx + SEA_CELL_M / 2
        const mz = cz + SEA_CELL_M / 2
        const o = owners.ownerAt(mx, mz)
        if (field.at(mx, mz) < SEA_NEAR_M && o >= 0 && live.has(o)) continue
        const corners: Array<[number, number]> = [[cx, cz], [cx + SEA_CELL_M, cz], [cx + SEA_CELL_M, cz + SEA_CELL_M], [cx, cz + SEA_CELL_M]]
        const hs = corners.map(([x, z]) => env.tiles.farDemAt(x, z))
        if (hs.every((h) => h !== null && h > seaY + 3)) continue
        // Seen from here only: the cells touching that sea, never a low plain or polder inland
        if (farSea) {
          if (hs.some((h) => h === null || h > seaY + 3)) continue
          const at = (x: number, z: number) => {
            const i = Math.round((x - x0) / step)
            const j = Math.round((z - z0) / step)
            return i >= 0 && j >= 0 && i < nx && j < nz && farSea[j * nx + i] === 1
          }
          if (!corners.some(([x, z]) => at(x, z)) && !at(mx, mz)) continue
        }
        const base = P.length / 3
        corners.forEach(([x, z], q) => {
          P.push(x, seaY, z)
          const h = hs[q]
          D.push(h === null ? 12 : Math.max(0, Math.min(12, seaY - h)))
          S.push(1)
          W.push(60)
        })
        I.push(base, base + 3, base + 2, base, base + 2, base + 1)
      }
    }
    if (I.length) {
      sea = new THREE.BufferGeometry()
      sea.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
      sea.setAttribute('wDepth', new THREE.Float32BufferAttribute(D, 1))
      sea.setAttribute('wSea', new THREE.Float32BufferAttribute(S, 1))
      sea.setAttribute('wShore', new THREE.Float32BufferAttribute(W, 1))
      // No current, no ice (water-material.ts)
      sea.setAttribute('wFlow', new THREE.Float32BufferAttribute(new Float32Array(W.length * 3), 3))
      sea.setIndex(I)
      sea.computeBoundingSphere()
      const m = new THREE.Mesh(sea, env.mats.water)
      m.frustumCulled = false
      m.userData.water = true
      group.add(m)
    }
  }
  env.tiles.release(FAR_USER)
  const frustum = new THREE.Frustum()
  const clip = new THREE.Matrix4()
  const eye = new THREE.Vector3()
  return {
    group,
    prepareDraw(camera) {
      frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
      eye.setFromMatrixPosition(camera.matrixWorld)
      for (const range of ranges) range.update(frustum, eye)
    },
    repaint: () => {
      repaint()
      hzRepaint?.()
      pkRepaint?.()
    },
    peaks: peakWhere,
    city: city ? { count: city.count, dropped: city.dropped, ms: Math.round(city.ms) } : undefined,
    dispose: () => {
      fg.dispose()
      if (city?.mesh) {
        city.mesh.geometry.dispose()
        city.mesh.dispose()
      }
      hzGeo?.dispose()
      pkGeo?.dispose()
      sea?.dispose()
      group.removeFromParent()
    },
  }
}

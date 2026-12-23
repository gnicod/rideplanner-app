// E6 fly-through: the real createWorldV2 under Node (env.ts), the plane of ?w3dfly flown along a route by an autopilot that
// aims at the route point a few seconds ahead (so it stays over the cached tiles), or (mode 'ride') the bike ridden with
// the saddle camera at a fixed speed for the same km, the A/B the calls are compared on. Both start cold: the first frame
// counted is the one the loader said ready on (the plane takes off then, the bike is played then).
//
// Per km of the route (the plane's km is the route's s nearest under it): frames, scene calls and triangles (mean, max),
// R0 / R1 cells live and the far rings at the km's end, frames with no live cell under the camera (the ground query has
// nothing there), the stream budget granted (mean) and spent (sum), the engine's metered frame body (max; virtual under
// HARNESS_DET), the real ms of the frame callback (max, not deterministic) and the scavenges (the caller's counter, not
// deterministic). `hash` is FNV-1a over the camera's position every frame: two runs under HARNESS_DET must match.
//
// E8b, the entries: 'route' (default) is createWorldV2 with the flight option (the ride adapter's ?w3dfly), 'flight' is
// createFlightWorld seeded at the route's point at fromKm, along the route, the autopilot following the route in the seed's
// frame. With `seed` there is no route: createFlightWorld at the seed and the autopilot holds its heading; km = metres
// flown along it. readyRealS is real seconds from the call to ready (the flight entries' DEM read included).

import { FakeElement, rafQueue, realNow } from './env'
import { gpxPoints } from './gpx'
import type { WorldV2DevProbe } from '@terrae/engine'
import { createWorldV2 } from '../../src/components/world-v2/ride-world-v2'
import { readW3dQuery, rideDevHooks, rideHideSource } from '../../src/components/world-v2/ride-debug'
import type { WorldHandle } from '../../src/components/world3d/world-scene'
import { localProjection } from '@terrae/engine/tooling/shared/projection'
import { rideEndpoints } from '../../src/config/world-endpoints'
import { DETAIL_LEVELS, type DetailTier } from '@terrae/engine/tooling/shared/detail'
import { createFlightWorld, flightController, YAW_RATE_MAX, type FlightInput, type WorldSeed } from '../../game-starter/flight'
import type { FlightControls } from '../../game-starter/flight/flight-input'
import type { RouteSpec } from './harness'

export interface FlyOpts {
  tier: DetailTier; mode: 'fly' | 'ride'; kph: number; fromKm: number; toKm: number; maxSimS: number; scavenges: () => number
  /** The plane's height over the ground, m (mode 'fly') */
  alt: number
  /** E8b: how the world is built (see the header); default 'route' */
  entry?: 'route' | 'flight'
  /** E8b: fly from this seed, no route (spec unused; fromKm 0, toKm = km flown) */
  seed?: WorldSeed
  /**
   * E8b: pace the frames on the wall clock (sim s = real s), for runs that wait on the network (--fetch, or tiles that fail
   * and are retried): unpaced, the sim flies on while a fetch is out and the plane outruns the stream. Use without HARNESS_DET
   */
  realtime?: boolean
  /** LV1: the plane's ground speed, m/s (the input's cruise; default: the height's own, 120 m/s at 1500 m) */
  mps?: number
}
/** LV1: the far rings over the flight: builds shown, the slowest build and piece, the sim s from a build's start to its swap, and how close the plane came to the shown build's R2 edge */
export interface FlyFar { builds: number; buildMsMax: number; pieceMsMax: number; trisMax: number; callsMax: number; startToShownMaxS: number; marginMinM: number; framesPastReach: number; slow: string }
export interface FlyKm {
  km: number; frames: number; callsMean: number; callsMax: number; trisMean: number; trisMax: number; r0Live: number; r1Live: number
  farCells: number; farHorizon: boolean; farBuilding: number; noCell: number; grantedMean: number; spentMs: number; bodyMaxMs: number
  realMaxMs: number; scavenges: number; agl: number
}
export interface FlyRow { route: string; mode: string; entry: string; seedDem: boolean | null; readyRealS: number; fromKm: number; toKm: number; readyS: number; readyBy: string; readyLoad: string; cellAtS: number; horizonAtS: number; entered: number; enteredCold: number; simS: number; frames: number; kms: FlyKm[]; hash: string; noCellAll: number; far?: FlyFar }

const tick = () => new Promise<void>((r) => setImmediate(r))
type FlyDev = { vehicle: { targetAgl: number; agl: number; pose(): { heading: number; speed: number; pos: { x: number; z: number } } }; input: FlightInput; controls: FlightControls }

type Line = { x: ArrayLike<number>; z: ArrayLike<number>; s: ArrayLike<number>; n: number }

/** The route's point at `m` metres along and the compass bearing (deg) to the point 300 m on: the 'flight' entry's seed */
function seedOnRoute(points: Array<{ lng: number; lat: number; distance: number }>, m: number, alt: number): WorldSeed {
  let i = 0
  while (i < points.length - 2 && points[i].distance < m) i++
  let j = i
  while (j < points.length - 1 && points[j].distance < points[i].distance + 300) j++
  const a = points[i]
  const b = points[j]
  const kx = Math.cos((a.lat * Math.PI) / 180)
  const heading = ((Math.atan2((b.lng - a.lng) * kx, b.lat - a.lat) * 180) / Math.PI + 360) % 360
  return { lat: a.lat, lon: a.lng, heading: +heading.toFixed(2), altitude: alt }
}

export async function flyThrough(spec: RouteSpec, o: FlyOpts): Promise<FlyRow> {
  const entry = o.seed ? 'seed' : o.entry ?? 'route'
  const points = o.seed ? [] : gpxPoints(spec.gpx)
  const stage = new FakeElement('div')
  const opts = { detail: DETAIL_LEVELS[o.tier], season: 'summer' as const }
  const t0 = realNow()
  let world: WorldHandle
  let flight: FlyDev | undefined
  let seedDem: boolean | null = null
  let seed: WorldSeed | null = null
  if (entry === 'route') {
    world = createWorldV2(stage as unknown as HTMLElement, points, { endpoints: rideEndpoints(), onHud: () => {}, ...opts, startM: o.fromKm * 1000, paused: true, controller: o.mode === 'fly' ? flightController(o.alt) : undefined })
  } else {
    seed = o.seed ?? seedOnRoute(points, o.fromKm * 1000, o.alt)
    // E8e: the engine reads no URL; the harness's page switches go in as the ride adapter hands them
    const fw = await createFlightWorld(stage as unknown as HTMLElement, seed, rideEndpoints(), { ...opts, debug: readW3dQuery(), devHooks: rideDevHooks(), hide: rideHideSource() })
    world = fw.world
    flight = fw.flight
    seedDem = fw.seedDem
  }
  const probe = world.dev!() as WorldV2DevProbe & { settled(): boolean }
  const canvas = stage.children[0]
  const attr = (k: string) => canvas.getAttribute(`data-${k}`) ?? ''
  let simT = 1000
  let wall0 = -1
  const step = async (): Promise<number> => {
    simT += 1000 / 60
    const cbs = rafQueue.splice(0)
    const w0 = realNow()
    if (wall0 < 0) wall0 = w0
    for (const cb of cbs) cb(simT)
    const ms = realNow() - w0
    await tick()
    // Realtime: the frame waits for the wall clock to catch up with the sim; a frame that ran late drops the sim back to it
    if (o.realtime) {
      const ahead = simT - 1000 - (realNow() - wall0)
      if (ahead > 0) await new Promise<void>((r) => setTimeout(r, ahead))
      else if (ahead < -1000 / 60) simT = 1000 + realNow() - wall0
    }
    return ms
  }
  // Cold start: until the loader says ready (the plane's loader is the adapter's: the first ring stands)
  const r0 = realNow()
  // E7a: when the first cell and the horizon came, sim s (where the cold start goes)
  let cellAtS = -1
  let horizonAtS = -1
  while (realNow() - r0 < 180000 && attr('ready') !== '1') {
    await step()
    if (cellAtS < 0 && Number(attr('cells-live')) > 0) cellAtS = +((simT - 1000) / 1000).toFixed(1)
    if (horizonAtS < 0 && attr('horizon') === '1') horizonAtS = +((simT - 1000) / 1000).toFixed(1)
  }
  const readyS = +((simT - 1000) / 1000).toFixed(1)
  const readyRealS = +((realNow() - t0) / 1000).toFixed(1)
  // E7a: why the loader started (band | timeout; the ride writes none) and the load bar on that frame
  const readyBy = attr('ready-by') || '-'
  const readyLoad = attr('load') || '-'
  // The route entry reads the plane from the adapter's dev global (as before E8b); the flight entries have the handle
  const dev = flight ?? (globalThis as { __worldV2Fly?: FlyDev }).__worldV2Fly
  if (o.mode === 'fly' && !dev) throw new Error('no plane: the flight option did not build one')
  if (o.mode === 'ride') probe.play(o.kph)
  if (dev) dev.controls.enabled = false
  // The line the autopilot follows: the matched route, or (flight entry) the GPX in the seed's frame, or (seed) none
  let tr: Line = probe.track
  if (entry === 'flight' && seed) {
    const pr = localProjection(seed.lon, seed.lat)
    const x: number[] = []
    const z: number[] = []
    for (const p of points) {
      const [px, pz] = pr.toLocal(p.lng, p.lat)
      x.push(px)
      z.push(pz)
    }
    tr = { x, z, s: points.map((p) => p.distance), n: points.length }
  }
  let cur = 0
  if (entry === 'flight') while (cur < tr.n - 1 && tr.s[cur] < o.fromKm * 1000) cur++
  // Seed: the take-off point and the seed's heading (the km flown are metres along it)
  const p0 = dev?.vehicle.pose().pos
  const x0 = p0?.x ?? 0
  const z0 = p0?.z ?? 0
  const h0 = seed ? (seed.heading * Math.PI) / 180 : 0
  /** The route's s nearest (x, z), searched forward from the last one (the plane follows the route) */
  const sAt = (x: number, z: number): number => {
    let best = Infinity
    for (let i = cur, end = Math.min(tr.n, cur + 400); i < end; i++) {
      const d = (tr.x[i] - x) ** 2 + (tr.z[i] - z) ** 2
      if (d < best) { best = d; cur = i }
    }
    return tr.s[cur]
  }
  const autopilot = () => {
    if (!dev) return
    const p = dev.vehicle.pose()
    if (entry === 'seed') {
      let e = h0 - p.heading
      while (e > Math.PI) e -= 2 * Math.PI
      while (e < -Math.PI) e += 2 * Math.PI
      dev.input.steer = Math.max(-1, Math.min(1, e / YAW_RATE_MAX))
      return
    }
    const s = sAt(p.pos.x, p.pos.z)
    let j = cur
    // The aim: 300 m or 5 s of flight along the route, whichever is further
    while (j < tr.n - 1 && tr.s[j] < s + Math.max(300, p.speed * 5)) j++
    const want = Math.atan2(tr.x[j] - p.pos.x, -(tr.z[j] - p.pos.z))
    let err = want - p.heading
    while (err > Math.PI) err -= 2 * Math.PI
    while (err < -Math.PI) err += 2 * Math.PI
    dev.input.steer = Math.max(-1, Math.min(1, err / YAW_RATE_MAX))
  }
  if (dev && o.mps) dev.input.cruise = o.mps
  // LV1: the far build's centre is the camera where a build started (the rings plan around the rider then); it is shown at the swap
  const farLog: FlyFar = { builds: 0, buildMsMax: 0, pieceMsMax: 0, trisMax: 0, callsMax: 0, startToShownMaxS: 0, marginMinM: Infinity, framesPastReach: 0, slow: '' }
  let farPend: { x: number; z: number; t: number } | null = null
  let farShown: { x: number; z: number } | null = null
  let farBuilds0 = probe.far().builds
  let farWas = probe.far().building
  const kmNow = (): number => entry === 'seed'
    ? ((probe.camera.position.x - x0) * Math.sin(h0) - (probe.camera.position.z - z0) * Math.cos(h0)) / 1000
    : (dev ? sAt(probe.camera.position.x, probe.camera.position.z) : probe.at()) / 1000
  const kms: FlyKm[] = []
  let k = blankKm(Math.floor(kmNow()) + 1)
  let sc0 = o.scavenges()
  let hash = 0x811c9dc5
  const bits = new Float64Array(3)
  const bytes = new Uint8Array(bits.buffer)
  let frames = 0
  let noCellAll = 0
  const simStart = simT
  let still = 0
  let lastKm = kmNow()
  while (kmNow() < o.toKm && simT - simStart < o.maxSimS * 1000) {
    autopilot()
    const ms = await step()
    frames++
    const C = probe.camera.position
    bits[0] = C.x
    bits[1] = C.y
    bits[2] = C.z
    for (let i = 0; i < 24; i++) hash = Math.imul(hash ^ bytes[i], 0x01000193) >>> 0
    const calls = Number(attr('calls')) || 0
    const tris = Number(attr('tris')) || 0
    const la = probe.lookahead()
    k.frames++
    k.callsMean += calls
    k.callsMax = Math.max(k.callsMax, calls)
    k.trisMean += tris
    k.trisMax = Math.max(k.trisMax, tris)
    k.grantedMean += la.budgetMs
    k.spentMs += la.spentMs
    k.bodyMaxMs = Math.max(k.bodyMaxMs, la.bodyMs)
    k.realMaxMs = Math.max(k.realMaxMs, ms)
    if (probe.heightAt(C.x, C.z) === null) { k.noCell++; noCellAll++ }
    const fs = probe.far()
    if (fs.building) k.farBuilding++
    if (fs.building && !farWas) farPend = { x: C.x, z: C.z, t: simT }
    farWas = fs.building
    if (fs.builds !== farBuilds0) {
      farBuilds0 = fs.builds
      if (farPend) {
        farShown = { x: farPend.x, z: farPend.z }
        farLog.startToShownMaxS = Math.max(farLog.startToShownMaxS, +((simT - farPend.t) / 1000).toFixed(1))
      }
      farLog.builds++
      if (fs.buildMs > farLog.buildMsMax) { farLog.buildMsMax = fs.buildMs; farLog.slow = fs.slow }
      farLog.pieceMsMax = Math.max(farLog.pieceMsMax, fs.maxPieceMs)
      farLog.trisMax = Math.max(farLog.trisMax, fs.tris)
      farLog.callsMax = Math.max(farLog.callsMax, fs.calls)
    }
    if (farShown) {
      // The R2 square reaches 25 km from its centre (R2_CLIP_M); the plane wants 20 km of it ahead (R2_REACH_M)
      const m = 25000 - Math.max(Math.abs(C.x - farShown.x), Math.abs(C.z - farShown.z))
      farLog.marginMinM = Math.min(farLog.marginMinM, Math.round(m))
      if (m < 20000 - 15000) farLog.framesPastReach++
    }
    const km = kmNow()
    if (km === lastKm) { if (++still > 1200) break } else { still = 0; lastKm = km }
    if (km >= k.km) {
      closeKm(k, probe, o.scavenges() - sc0, dev)
      kms.push(k)
      sc0 = o.scavenges()
      k = blankKm(Math.floor(km) + 1)
    }
  }
  if (k.frames > 0) { closeKm(k, probe, o.scavenges() - sc0, dev); kms.push(k) }
  // E7a: cells entered after ready, and how many were not live in the band's ring when the camera got there
  const la = probe.lookahead()
  const row: FlyRow = { route: entry === 'seed' && seed ? `seed ${seed.lat},${seed.lon}` : spec.name, mode: o.mode, entry, seedDem, readyRealS, fromKm: o.fromKm, toKm: +kmNow().toFixed(2), readyS, readyBy, readyLoad, cellAtS, horizonAtS, entered: la.entered.length, enteredCold: la.enteredCold, simS: +((simT - simStart) / 1000).toFixed(1), frames, kms, hash: hash.toString(16).padStart(8, '0'), noCellAll, far: farLog }
  world.dispose()
  rafQueue.length = 0
  return row
}

function blankKm(km: number): FlyKm {
  return { km, frames: 0, callsMean: 0, callsMax: 0, trisMean: 0, trisMax: 0, r0Live: 0, r1Live: 0, farCells: 0, farHorizon: false, farBuilding: 0, noCell: 0, grantedMean: 0, spentMs: 0, bodyMaxMs: 0, realMaxMs: 0, scavenges: 0, agl: 0 }
}

function closeKm(k: FlyKm, probe: WorldV2DevProbe, scavenges: number, dev: FlyDev | undefined): void {
  const n = Math.max(1, k.frames)
  k.callsMean = Math.round(k.callsMean / n)
  k.trisMean = Math.round(k.trisMean / n)
  k.grantedMean = +(k.grantedMean / n).toFixed(2)
  k.spentMs = +k.spentMs.toFixed(1)
  k.bodyMaxMs = +k.bodyMaxMs.toFixed(1)
  k.realMaxMs = +k.realMaxMs.toFixed(1)
  const s = probe.stats()
  k.r0Live = s.liveR0
  k.r1Live = s.liveR1
  const f = probe.far()
  k.farCells = f.cells
  k.farHorizon = f.horizon
  k.scavenges = scavenges
  k.agl = dev ? Math.round(dev.vehicle.agl) : 0
}

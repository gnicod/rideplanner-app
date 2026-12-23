// window.__world3dDev: a small runtime API for the review tool (tools/w3d-shots.mjs). It moves
// the rider and camera and changes light, season, quality tier and the living extras without a
// rebuild, waits for the light to settle, and reports render stats and geometry checks.
// Active only in a dev server, with ?w3ddev in the URL, or with the localStorage flag
// `rideplanner:w3ddev` = 1 (the tool sets it); never in a normal session. The gate is the ride
// app's (E8e: ride-gates.ts devHookEnabled).
// E8d: no React and no store here; the ride app's hook (use-world3d-dev.ts) installs it and hands in the ride's date.

import type { WorldDevProbe } from '../../../packages/terrae-cycling'
import type * as THREE from 'three'
import type { PostQuality } from '@terrae/engine/scene'
import type { CameraMode, WorldHandle } from './world-scene'
import { resolveSeason, SEASON_PICKS, type SeasonPick, TIME_PICKS_V2, type TimePickV2 } from '@terrae/engine/environment'
import { belowGround, worldInvariants, type InvariantResult } from '../../lib/world3d/dev-invariants'
import { MOTION } from '../../../packages/terrae-cycling/riding'
import { tangentAt, trackAt } from '@terrae/engine/routes'
import type { ShotKind } from '../../lib/world3d/tv-director'
import { devHookEnabled } from '../world-v2/ride-gates'

export type { WorldDevProbe } from '../../../packages/terrae-cycling'

export { devHookEnabled }

export interface DevShot {
  km?: number
  cam?: CameraMode
  light?: string
  season?: string
  q?: PostQuality | 'auto'
  life?: boolean
  /** Frames to render after everything settled (default 2: the camera snaps and culls on the first) */
  frames?: number
}

export interface DevSetters {
  setCam(c: CameraMode): void
  setSeason(s: SeasonPick): void
  setTime(t: TimePickV2): void
}

export interface World3dDevApi {
  version: 1
  ready(): boolean
  apply(shot: DevShot): Promise<{ light: string; km: number; settleMs: number }>
  frames(n: number): Promise<void>
  stats(): { calls: number; triangles: number; geometries: number; textures: number; programs: number }
  invariants(): InvariantResult[]
  /** The canvas as a PNG data URL, read right after the world draws a frame (no compositor round trip) */
  snapshot(): Promise<string>
  /**
   * Pace the frame loop to the GPU (at most one world frame in flight). SwiftShader queues
   * frames without back-pressure, so a readback otherwise waits for seconds of backlog.
   * Review tool only: on a real GPU it would cost the pipelining
   */
  pace(on: boolean): void
  local(): { km: number; cameraUnderGround: number; riderUnderGround: number; cameraY: number; riderY?: number; camera?: string; cameraDist?: number; cameraFov?: number; tvPlan?: string }
  /** Wait until the world streamed in everything the window around the rider wants */
  settle(timeoutMs?: number): Promise<{ ms: number }>
  /** Streaming figures (WorldDevProbe.stream) */
  stream(): ReturnType<WorldDevProbe['stream']> | null
  resetFrameStats(): void
  /** Ride on the slider power at `k` times real time (0 pauses): the review tool's long rides */
  play(k: number, watts?: number): void
  /** Ground minus road height at `offset` metres right of our road, every `step` m over [s0, s1] (null off the built ground) */
  heights(s0: number, s1: number, step: number, offset: number): Array<[number, number | null]>
  /** A TV shot now (e2e: TV cameras Often, then this): true when it started; the canvas says data-camera="tv-<kind>" */
  tv(kind: ShotKind): boolean
  /** J13b: the rider's road every `step` m from `back` behind to `ahead` ahead, [s, x, z] (the render harness's frame metrics, as v2's) */
  riderTrack(back?: number, ahead?: number, step?: number): { s: number; track: number[][] }
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()))

/** Wait (frame by frame) until the world around the rider is streamed in */
async function settle(p: WorldDevProbe, timeoutMs: number): Promise<{ ms: number }> {
  const t0 = performance.now()
  // A seek replans on the next frame: give it two
  p.boost(true)
  try {
    await nextFrame()
    await nextFrame()
    while (!p.settled()) {
      if (performance.now() - t0 > timeoutMs) throw new Error(`world3d never settled (${p.stream().doing})`)
      await nextFrame()
    }
  } finally {
    p.boost(false)
  }
  return { ms: Math.round(performance.now() - t0) }
}

/** Ids handed out by the paced requestAnimationFrame: far above the browser's own */
const PACED_ID0 = 1_000_000_000

/**
 * requestAnimationFrame gated on a fence after each frame our renderer draws: a callback
 * waits (re-queued) until the GPU finished the previous world frame. `after` runs in the
 * same task right after a callback that drew (the drawing buffer still holds the frame)
 */
function paceFrames(gl: WebGL2RenderingContext, drew: () => number, after: () => void): () => void {
  const raw = window.requestAnimationFrame.bind(window)
  const rawCancel = window.cancelAnimationFrame.bind(window)
  const live = new Map<number, number>()
  let fence: WebGLSync | null = null
  // The frame (rAF timestamp) in which the last fence cleared: every callback of that frame
  // runs, or the world's own callback (always first in line) would starve the others
  let open = -1
  let next = PACED_ID0
  window.requestAnimationFrame = (cb) => {
    const id = next++
    const tick = (t: number) => {
      if (fence && t !== open) {
        if (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) {
          live.set(id, raw(tick))
          return
        }
        gl.deleteSync(fence)
        fence = null
        open = t
      }
      live.delete(id)
      const before = drew()
      cb(t)
      if (drew() !== before) {
        if (fence) gl.deleteSync(fence)
        fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
        gl.flush()
        after()
      }
    }
    live.set(id, raw(tick))
    return id
  }
  // Stays installed: a paced id cancelled after pacing stopped still finds its frame
  window.cancelAnimationFrame = (id) => {
    const r = live.get(id)
    live.delete(id)
    rawCancel(r ?? id)
  }
  return () => {
    window.requestAnimationFrame = raw
  }
}

/** What the dev API reads from its host beyond the world's own setters: the ride's date (a season pick resolves against it) */
export interface DevHost extends DevSetters {
  rideDate(): Date | null | undefined
}

/** Installs window.__world3dDev over the world `getWorld` returns (dev gate only); the returned function takes it down */
export function installWorld3dDev(getWorld: () => WorldHandle | null, { setCam, setSeason, setTime, rideDate }: DevHost): () => void {
  if (!devHookEnabled()) return () => {}
  const probe = () => getWorld()?.dev() ?? null
  let unpace: (() => void) | null = null
  let snapWanted: ((url: string) => void) | null = null
  const takeSnap = () => {
    if (!snapWanted) return
    const done = snapWanted
    snapWanted = null
    done(probe()?.renderer.domElement.toDataURL('image/png') ?? '')
  }
  const canvasLight = () => document.querySelector<HTMLCanvasElement>('[data-testid="world3d-canvas"]')?.dataset.light ?? ''
  const frames = async (n: number) => {
    for (let i = 0; i < n; i++) await nextFrame()
  }
  const api: World3dDevApi = {
    version: 1,
    ready: () => !!probe(),
    frames,
    apply: async (shot) => {
      const p = probe()
      const w = getWorld()
      if (!p || !w) throw new Error('world3d not ready')
      const t0 = performance.now()
      const [curSeason, curLight] = canvasLight().split(' ')
      if (shot.season !== undefined && !(SEASON_PICKS as string[]).includes(shot.season)) throw new Error(`unknown season ${shot.season}`)
      if (shot.light !== undefined && !(TIME_PICKS_V2 as string[]).includes(shot.light)) throw new Error(`unknown light ${shot.light}`)
      if (shot.season !== undefined) setSeason(shot.season as SeasonPick)
      if (shot.light !== undefined) setTime(shot.light as TimePickV2)
      if (shot.cam) setCam(shot.cam)
      if (shot.q) w.setQuality(shot.q)
      if (shot.life !== undefined) p.setLife(shot.life)
      if (shot.km !== undefined) {
        p.seek(shot.km * 1000)
        // The world streams in around the new spot
        await settle(p, 600_000)
      }
      // The light re-grades over 1.2 s and names itself on the canvas when done
      const season = shot.season !== undefined ? resolveSeason(shot.season as SeasonPick, rideDate()) : curSeason
      const want = `${season} ${shot.light ?? curLight}`
      while (canvasLight() !== want) {
        if (performance.now() - t0 > 20_000) throw new Error(`light never settled on "${want}" (now "${canvasLight()}")`)
        await nextFrame()
      }
      await frames(shot.frames ?? 2)
      return { light: canvasLight(), km: p.at() / 1000, settleMs: Math.round(performance.now() - t0) }
    },
    stats: () => {
      const info = probe()?.renderer.info
      return { calls: info?.render.calls ?? 0, triangles: info?.render.triangles ?? 0, geometries: info?.memory.geometries ?? 0, textures: info?.memory.textures ?? 0, programs: info?.programs?.length ?? 0 }
    },
    // Paced: taken in the task that drew the next frame. Unpaced: queued after the world's
    // own rAF callback, so the drawing buffer still holds that frame
    snapshot: () => new Promise<string>((resolve) => {
      if (unpace) snapWanted = resolve
      else requestAnimationFrame(() => resolve(probe()?.renderer.domElement.toDataURL('image/png') ?? ''))
    }),
    pace: (on) => {
      // Paced shots under reduced motion hold the water still (reduced motion alone only slows it; --motion keeps it moving)
      MOTION.frozen = on && typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
      const p = probe()
      if (on && !unpace && p) {
        const gl = p.renderer.getContext()
        if (gl instanceof WebGL2RenderingContext) unpace = paceFrames(gl, () => p.renderer.info.render.frame, takeSnap)
      } else if (!on && unpace) {
        unpace()
        unpace = null
      }
    },
    // Over the chunks live now (a long ride's shots ask after each viewpoint)
    invariants: () => {
      const p = probe()
      if (!p) return []
      // The live chunks' side roads gathered once (the probe gathers them on every read)
      return worldInvariants({ track: p.track, stretches: p.stretches, sideRoads: p.sideRoads, heightAt: p.heightAt })
    },
    settle: async (timeoutMs = 600_000) => {
      const p = probe()
      if (!p) throw new Error('world3d not ready')
      return settle(p, timeoutMs)
    },
    stream: () => probe()?.stream() ?? null,
    play: (k, watts) => {
      const w = getWorld()
      if (!w) return
      if (watts) w.setPower(watts)
      w.setTimeScale(Math.max(1, k))
      w.setPaused(k <= 0)
    },
    heights: (s0, s1, step, offset) => {
      const p = probe()
      if (!p) return []
      const out: Array<[number, number | null]> = []
      for (let s = s0; s <= s1; s += step) {
        const c = trackAt(p.track, s)
        const [tx, tz] = tangentAt(p.track, s)
        const h = p.heightAt(c.x - tz * offset, c.z + tx * offset)
        out.push([s, h === null ? null : +(h - c.y).toFixed(2)])
      }
      return out
    },
    resetFrameStats: () => probe()?.resetFrameStats(),
    tv: (kind) => probe()?.tvForce(kind) ?? false,
    riderTrack: (back = 20, ahead = 80, step = 2) => {
      const p = probe()
      if (!p) return { s: 0, track: [] }
      const s = p.at()
      const o: number[][] = []
      for (let m = Math.max(0, s - back); m <= Math.min(p.track.total, s + ahead); m += step) {
        const c = trackAt(p.track, m)
        // J13d: the height too (the elevation audit compares v1's ridden profile with v2's)
        o.push([m, c.x, c.z, c.y])
      }
      return { s, track: o }
    },
    local: () => {
      const p = probe()
      if (!p) return { km: 0, cameraUnderGround: 0, riderUnderGround: 0, cameraY: 0 }
      const c = p.camera.position
      const r = p.rider.position
      return { km: p.at() / 1000, cameraUnderGround: belowGround(p.heightAt, c.x, c.y, c.z, 0.3), riderUnderGround: belowGround(p.heightAt, r.x, r.y, r.z), cameraY: c.y, riderY: r.y, cameraDist: Math.round(c.distanceTo(r)), camera: p.renderer.domElement.dataset.camera ?? '', cameraFov: (p.camera as THREE.PerspectiveCamera).fov, tvPlan: p.renderer.domElement.dataset.tvPlan }
    },
  }
  const win = window as unknown as { __world3dDev?: World3dDevApi }
  win.__world3dDev = api
  return () => {
    unpace?.()
    if (win.__world3dDev === api) delete win.__world3dDev
  }
}

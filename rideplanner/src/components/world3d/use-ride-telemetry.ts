import { useCallback, useEffect, useRef, type RefObject } from 'react'
import { apiClient } from '../../services/api-client'
import { RIDE_CHANGELOG } from '../../ride/ride-changelog'
import {
  FLUSH_EVERY_MS,
  FrameRing,
  LateTracker,
  SAMPLE_EVERY_MS,
  TelemetryCollector,
  blobToBase64,
  buildSample,
  errorEvent,
  type TelemetryBatch,
  type WorldReading,
} from '../../lib/ride-telemetry'
import type { WorldHandle } from './world-scene'
import type { WorldV2DevProbe } from '@terrae/engine/renderer'

/** Build id for the logs: the newest Ride changelog entry (the bundle carries no release number) */
function appVersion(): string {
  const env = (import.meta.env.VITE_APP_VERSION as string | undefined) ?? ''
  return (env || RIDE_CHANGELOG[0]?.id || 'dev').slice(-32)
}

/** A keepalive request body may not pass 64 KB */
const KEEPALIVE_MAX_CHARS = 60000
const CAPTURE_TIMEOUT_MS = 2500

function readWorld(w: WorldHandle, kind: 'v1' | 'v2', tier: string, post: string | null, hud: { distanceM: number; speedKmh: number }): WorldReading {
  const d = w.dev()
  const base = { s: hud.distanceM, kph: hud.speedKmh, tier, post, world: kind }
  if (kind === 'v2') {
    const v2 = d as WorldV2DevProbe
    const r = v2.render()
    const st = v2.stats()
    return { ...base, cells: v2.riderCells(), stats: { live: st.live, building: st.building, lastBuildMs: st.lastBuildMs, tickMs: { max: st.tickMs.max } }, render: { drawnTris: r.drawnTris, calls: r.drawnCalls, heapMb: r.heapMb, post: r.post }, post: r.post }
  }
  const info = d.renderer.info.render
  const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
  const sm = d.stream()
  return { ...base, cells: null, stats: { live: sm.memory.chunks, building: null, lastBuildMs: null, tickMs: { max: sm.stats.maxTickMs } }, render: { tris: info.triangles, calls: info.calls, heapMb: mem ? Math.round(mem.usedJSHeapSize / 104857.6) / 10 : 0 } }
}

export interface RideTelemetryInput {
  worldRef: RefObject<WorldHandle | null>
  stageRef: RefObject<HTMLElement | null>
  /** Telemetry on for this device (Garage > Settings, lib/ride-telemetry.ts telemetryEnabled) */
  enabled: boolean
  rideKey: string
  world: 'v1' | 'v2'
  /** The world is built and the ride can start */
  ready: boolean
  /** Loader progress, while loading */
  load: { phase: string; done: number; total: number } | null
  tier: string
  /** The post tier the view knows (v1); v2 reports its own */
  post: string | null
  getHud: () => { distanceM: number; speedKmh: number; finished: boolean } | null
}

/**
 * While a ride runs: a sample every 5 s, events (cell-late, quality steps, load, errors, context
 * loss, visibility, finish), a Mark button's frame and note, sent in batches every 30 s and on
 * page hide to POST /v1/ride-telemetry. Nothing is sent when logged out (no token). Returns mark()
 */
export function useRideTelemetry(inp: RideTelemetryInput): { mark: (note: string) => Promise<boolean> } {
  const { enabled, rideKey, world, ready, load, tier, post } = inp
  const live = useRef(inp)
  live.current = inp
  const collector = useRef<TelemetryCollector | null>(null)
  const t0 = useRef(0)
  const flushRef = useRef<(keepalive?: boolean) => Promise<void>>(async () => {})
  const loadSeen = useRef('')

  useEffect(() => {
    if (!enabled) return
    const c = new TelemetryCollector({ rideKey, appVersion: appVersion(), device: navigator.userAgent.slice(0, 200), world })
    collector.current = c
    t0.current = performance.now()
    loadSeen.current = ''
    const secs = () => (performance.now() - t0.current) / 1000
    const frames = new FrameRing()
    const late = new LateTracker()
    let rafId = 0
    let prev = 0
    let lastP95 = 0
    let lastQ = `${live.current.tier}|${live.current.post ?? ''}`
    let finished = false
    let sending = false

    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop)
      if (prev && !document.hidden) frames.push(now - prev)
      prev = document.hidden ? 0 : now
    }
    rafId = requestAnimationFrame(loop)

    const flush = async (keepalive = false) => {
      c.seal()
      if (sending || !c.queue.length) return
      sending = true
      try {
        while (c.queue.length) {
          const batch: TelemetryBatch = c.queue[0]
          const big = JSON.stringify(batch).length > KEEPALIVE_MAX_CHARS
          const status = await apiClient.postRideTelemetry(batch, keepalive && !big)
          // Logged out: nothing is kept. Server refused it for good (bad shape, too big): drop it. Else keep and retry later
          if (status === null) {
            c.queue.length = 0
          } else if ((status >= 200 && status < 300) || status === 400 || status === 413) {
            c.queue.shift()
          } else break
        }
      } catch {
        // Offline: the batches wait (50 at most)
      } finally {
        sending = false
      }
    }
    flushRef.current = flush

    const sample = () => {
      const { worldRef, getHud, tier: tr, post: po, world: wk, ready: rd } = live.current
      const w = worldRef.current
      const hud = getHud()
      const f = frames.take()
      if (!w || !hud || !rd || finished) return
      try {
        const s = buildSample(secs(), readWorld(w, wk, tr, po, hud), f)
        lastP95 = s.frameP95
        c.addSample(s)
      } catch {
        // A probe that throws must not stop the ride
      }
    }

    const tick = () => {
      const { worldRef, getHud, tier: tr, post: po, world: wk, ready: rd } = live.current
      const w = worldRef.current
      const hud = getHud()
      bindCanvas()
      if (!w || !rd) return
      if (hud?.finished && !finished) {
        finished = true
        sample()
        for (const e of late.finish(performance.now(), secs())) c.addEvent(e)
        c.addEvent({ type: 'finish', t: Math.round(secs() * 10) / 10, distanceM: Math.round(hud.distanceM) })
        void flush()
        return
      }
      try {
        if (wk === 'v2') {
          const cells = (w.dev() as WorldV2DevProbe).riderCells()
          for (const e of late.update(performance.now(), cells, secs())) c.addEvent(e)
        }
        const postNow = wk === 'v2' ? ((w.dev() as WorldV2DevProbe).render().post as string) : po
        const q = `${tr}|${postNow ?? ''}`
        if (q !== lastQ) {
          const [fromTier, fromPost] = lastQ.split('|')
          c.addEvent({ type: 'quality-step', t: Math.round(secs() * 10) / 10, from: { tier: fromTier, post: fromPost || null }, to: { tier: tr, post: postNow }, reason: fromTier !== tr ? 'tier' : 'post', frameP95: lastP95 })
          lastQ = q
        }
      } catch {
        // see sample()
      }
    }

    const onError = (e: ErrorEvent) => {
      if (/ResizeObserver loop/.test(e.message)) return
      c.addEvent(errorEvent(secs(), e.message, e.error instanceof Error ? e.error.stack : undefined))
    }
    const onRejection = (e: PromiseRejectionEvent) => {
      const r = e.reason as unknown
      c.addEvent(errorEvent(secs(), r instanceof Error ? r.message : r, r instanceof Error ? r.stack : undefined))
    }
    const onVisibility = () => {
      c.addEvent({ type: 'visibility', t: Math.round(secs() * 10) / 10, state: document.hidden ? 'hidden' : 'visible' })
      if (document.hidden) void flush(true)
    }
    const onPageHide = () => void flush(true)
    const onContextLost = () => c.addEvent({ type: 'context-lost', t: Math.round(secs() * 10) / 10 })
    // The canvas is made with the world, after this effect: bound on the first tick that finds it
    let canvas: HTMLCanvasElement | null = null
    const bindCanvas = () => {
      if (canvas) return
      canvas = live.current.stageRef.current?.querySelector('canvas') ?? null
      canvas?.addEventListener('webglcontextlost', onContextLost)
    }
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onPageHide)
    const tickId = window.setInterval(tick, 1000)
    const sampleId = window.setInterval(sample, SAMPLE_EVERY_MS)
    const flushId = window.setInterval(() => void flush(), FLUSH_EVERY_MS)

    return () => {
      cancelAnimationFrame(rafId)
      window.clearInterval(tickId)
      window.clearInterval(sampleId)
      window.clearInterval(flushId)
      const bound: HTMLCanvasElement | null = canvas
      bound?.removeEventListener('webglcontextlost', onContextLost)
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onPageHide)
      if (!finished && live.current.ready) {
        for (const e of late.finish(performance.now(), secs())) c.addEvent(e)
        c.addEvent({ type: 'finish', t: Math.round(secs() * 10) / 10, left: true })
      }
      void flush(true)
      collector.current = null
      flushRef.current = async () => {}
    }
  }, [enabled, rideKey, world])

  // The loader: each phase or count change, then the time to the first R0 cells
  useEffect(() => {
    const c = collector.current
    if (!c || !load) return
    const key = `${load.phase}:${load.done}`
    if (key === loadSeen.current) return
    loadSeen.current = key
    c.addEvent({ type: 'load', t: Math.round(((performance.now() - t0.current) / 1000) * 10) / 10, phase: load.phase, done: load.done, total: load.total })
  }, [load, enabled])

  useEffect(() => {
    const c = collector.current
    if (!c || !ready) return
    c.addEvent({ type: 'load', t: Math.round(((performance.now() - t0.current) / 1000) * 10) / 10, phase: 'ready', done: load?.total ?? 0, total: load?.total ?? 0, firstCellsMs: Math.round(performance.now() - t0.current), tier, post })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, enabled])

  const mark = useCallback(async (note: string): Promise<boolean> => {
    const c = collector.current
    const w = live.current.worldRef.current
    if (!c || !w) return false
    const t = (performance.now() - t0.current) / 1000
    let jpeg: string | undefined
    try {
      const blob = await Promise.race([w.captureFrame(), new Promise<null>((r) => setTimeout(() => r(null), CAPTURE_TIMEOUT_MS))])
      if (blob) jpeg = await blobToBase64(blob)
    } catch {
      jpeg = undefined
    }
    c.addMark(t, note, jpeg)
    void flushRef.current()
    return true
  }, [])

  return { mark }
}

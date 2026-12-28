// The ride game on the world engine (E3, out of create-world-v2's frame): the race (ghosts, peloton, the time trial's
// countdown, the start ramp, the TV and podium cameras), the opening (aerial, swoop), the road probe, the loader's phases
// until the ride is ready and the hold's panel after it, the per-frame stats and the slow telemetry (ride-game-stats.ts,
// ride-game-telemetry.ts) and the HUD at 8 Hz.
//
// Hooks, not a two-phase tick: the old loop's game work sits at four points of the world's order (after place() the race
// and its camera take; then the opening and the probe; after the stream the stats; after the ledger the telemetry), and a
// split into "engine then game" would have moved the race's camera after the world read the camera (cars, trains, sky,
// LODs) and the stats after the LOD pass and the ledger changed their numbers: not byte-identical. The engine calls the
// game's GameHooks at those points and `after()` runs on the EngineFrame once the frame is drawn.

import type { RaceProps } from '../../index'
import type { CameraTake } from '@terrae/engine/contracts'
import * as THREE from 'three'
import type { EngineFrame, GameHooks } from '@terrae/engine/simulation'
import type { BikeVehicle } from '../engine/bike-vehicle'
import type { RouteGameContext, RideGame } from '@terrae/engine/contracts'
import type { VehicleInput } from '@terrae/engine/simulation'
import { holdText } from '@terrae/engine'
import { R0_CELLS } from '@terrae/engine/simulation'
import type { RiderRig } from './rider-rig'
import { casterStats } from '@terrae/engine/scene-kit'
import { RIDE_READY_TIMEOUT_MS, readyBy, readyCount, type ReadyView } from '@terrae/engine/simulation'

/** The ride starts with fewer than nine R0 cells live after this long (one live at least); E7a: the route policy's rule owns it */
export const READY_TIMEOUT_MS = RIDE_READY_TIMEOUT_MS
/** A probe every this many metres ridden: road height against the terrain under the camera (J5) */
export const PROBE_EVERY_M = 50
/** The HUD's period, ms (8 Hz) */
export const HUD_EVERY_MS = 125

export interface RideGameDeps extends RouteGameContext {
  bike: BikeVehicle
  input: VehicleInput
  rig: RiderRig
}

export function createRideGame(d: RideGameDeps): RideGame {
  const { setAttr, attr, control: state, stream, hud, opts, bike, input, rig, camera, canvas, draws } = d
  const view = d.reviewView
  const saddle = d.saddle
  const camFwd = new THREE.Vector3()
  const ridePos = new THREE.Vector3()
  const rideLook = new THREE.Vector3()
  const raceRider = new THREE.Vector3()
  const raceLook = new THREE.Vector3()
  let probeS = -1e9
  let waitingNow = false
  let waitWhy = ''
  let loadText = 'build 9/9'
  let loadPhase: 'terrain' | 'map' | 'build' | '' = ''
  let loadDone = -1
  let castAt = 0
  let hudAt = 0
  let lookQuality = ''
  const firstFrameAt = performance.now()
  // E7a: the loader asks the policy's rule (the route's: CORE_READY_RULE) over this frame's R0 count; the clock is read
  // only when the timeout can decide, as before. One view, one count, one clock reader: nothing made a frame
  let coreNow = 0
  const coreView: ReadyView = { coreLive: () => coreNow, ringOfKey: () => null, horizon: () => false, planned: () => false }
  const rideCount = readyCount()
  const sinceFirst = () => performance.now() - firstFrameAt
  const hooks: GameHooks<CameraTake> = {
    placed: (f) => {
      const race = d.race()
      if (!race) return undefined
      const { dt, pose } = f
      const track = d.ot().track
      const rp: RaceProps | null = race.update({
        dt, s: pose.s, v: pose.speed, track, riding: !state.paused && !hud.finished, held: rig.looking || view || saddle, paused: state.paused,
        finished: hud.finished, aspect: camera.aspect, powerW: input.power, riderPos: raceRider.set(hud.x, hud.altitudeM, hud.z), camPos: camera.position, camLook: raceLook.copy(camera.getWorldDirection(camFwd)).multiplyScalar(30).add(camera.position), fov: camera.fov,
      })
      state.countdown = (rp?.tt?.countdown ?? 0) > 0
      rig.rider.setTT(!!rp?.tt)
      rig.rider.setJersey(rp?.userJersey ?? null, rp?.userKit, rp)
      const ramp = race.rampAt(pose.s)
      if (ramp.lift > 0) rig.group.position.y += ramp.lift
      if (rp?.shot === 'coast' && rp.coast && !rig.reducedMotion) {
        rig.rider.pose(rig.crank, rig.wheel, rig.stroke.standing, undefined, pose.speed, rig.stroke, rp.coast)
        raceRider.copy(rig.group.position)
      }
      const take = view || saddle ? null : race.camera({
        dt, s: pose.s, v: pose.speed, track, riding: !state.paused && !hud.finished, held: rig.looking, paused: state.paused, finished: hud.finished, aspect: camera.aspect,
        powerW: input.power, riderPos: raceRider, camPos: camera.position, camLook: raceLook, fov: camera.fov,
      })
      return take ?? null
    },
    framed: (f) => {
      const t = f.t
      const opening = d.opening()
      // J13d: the opening poses the camera (aerial, then the swoop to the ride pose this frame computed); the rider hides meanwhile
      if (opening && opening.phase !== 'done') {
        ridePos.copy(camera.position)
        rideLook.copy(camera.getWorldDirection(camFwd)).multiplyScalar(30).add(ridePos)
        if (opening.phase === 'aerial') {
          const a = opening.aerial(t, Math.min(1, d.liveCoreNow() / R0_CELLS))
          f.drawFrame = a.draw
          f.drawFocus = a.focus
        } else if (opening.swoop(t, ridePos, rideLook)) {
          rig.group.visible = true
          setAttr('intro', 'done')
          opts.onIntroDone?.()
        }
      }
      opening?.tick(t)
      const pose = f.pose
      if (pose.s - probeS >= PROBE_EVERY_M || pose.s < probeS) {
        probeS = pose.s
        d.probeRoad(hud.x, hud.z)
      }
    },
    streamed: (f) => d.stats(f),
    beforeRender: (f) => d.telemetry(f),
  }
  const after = (f: EngineFrame) => {
    const t = f.t
    const opening = d.opening()
    const pose = f.pose
    // The aerial view sees the whole region: a slow phone draws it every few frames, never the cells' stream starving behind it
    if (f.drawFrame && opening && opening.phase === 'aerial') opening.noteCost(performance.now() - f.drawAt)
    // Loader (J13): phases over the rider's 9 R0 cells; ready only when all are live and this frame has rendered
    if (!stream.ready) {
      const core = f.liveCore
      const phase: 'terrain' | 'map' | 'build' = core > 0 ? 'build' : f.building > 0 ? 'map' : 'terrain'
      if (phase !== loadPhase || core !== loadDone) {
        loadPhase = phase
        loadDone = core
        opts.onLoad?.({ phase, done: Math.min(core, R0_CELLS), total: R0_CELLS })
        loadText = `${phase} ${Math.min(core, R0_CELLS)}/${R0_CELLS}`
        setAttr('load', loadText)
      }
      coreNow = core
      const rule = stream.readyRule
      const cellsUp = readyBy(rule.count(coreView, rideCount), rule.timeoutMs, sinceFirst) !== null
      // The R0 ring is live and an aerial frame has been drawn; the opening holds its 3.2 s at least (a tap skips the hold)
      if (cellsUp && (!opening || opening.phase === 'done' || (opening.started() && opening.holdOver(t)))) {
        stream.markReady()
        setAttr('ready', '1')
        opts.onReady?.({ demShare: 1, osmOk: true })
        if (opening && opening.phase === 'aerial' && !opening.still) {
          opening.startSwoop(t)
          setAttr('intro', 'swoop')
        } else {
          opening?.finishNow()
          rig.group.visible = true
          setAttr('intro', 'done')
          opts.onIntroDone?.()
        }
      }
    } else {
      // SL1: the hold for the road ahead shows the same "building the road ahead" panel (downloading says so), and the load hook
      const noGround = !hud.finished && d.groundY(hud.x, hud.z) === -Infinity
      const holdWhy = stream.hold.decision.reason
      const wait = noGround || holdWhy !== null
      const why = holdWhy === 'downloading' ? 'downloading' : wait ? 'building' : ''
      if (wait !== waitingNow || why !== waitWhy) {
        waitingNow = wait
        waitWhy = why
        opts.onWaiting?.(wait, why || undefined)
        setAttr('waiting', wait ? '1' : '0')
      }
      setAttr('load', holdWhy ? holdText(holdWhy) : loadText)
    }
    attr.num('calls', draws.calls)
    attr.num('tris', draws.tris)
    if (t - castAt > 1000 && d.dev) {
      castAt = t
      setAttr('casters', casterStats(d.scene, hud.x, hud.z, 70))
    }
    const quality = d.quality()
    if (attr.changed('look', draws.shadowCalls, draws.shadowTris, draws.postCalls) || quality !== lookQuality) {
      lookQuality = quality
      setAttr('look', `post ${quality} shadows ${quality !== 'off' ? 1 : 0} shadow-calls ${draws.shadowCalls} shadow-tris ${draws.shadowTris} post-calls ${draws.postCalls}`)
    }
    if (t - hudAt > HUD_EVERY_MS) {
      hudAt = t
      hudTick(pose.s, pose.speed)
      opts.onHud({ ...hud })
    }
  }
  /** The HUD's fields at 8 Hz (the `{ ...hud }` copy for the view stays in after(): the view job owns it) */
  const hudTick = (s: number, speed: number) => {
    const tr = d.ot().track
    const race = d.race()
    hud.distanceM = s
    hud.totalM = tr.total
    hud.toGoM = Math.max(0, tr.total - s)
    hud.speedKmh = state.paused || hud.finished ? 0 : speed * 3.6
    hud.grade = tr.n >= 2 ? bike.follower.gradeAt(s) * 100 : 0
    hud.crr = d.crrAt(s)
    hud.surfaceId = d.surface().idAt(s)
    hud.looking = rig.looking
    hud.lookPitch = rig.lookPitch
    hud.town = race ? race.town() : null
    if (race) {
      const rh = race.hud(camera, canvas.clientWidth || 1, canvas.clientHeight || 1, s)
      hud.ghosts = rh.ghosts
      hud.tv = rh.tv
    }
  }
  return { hooks, after }
}

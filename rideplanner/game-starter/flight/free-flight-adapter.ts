// Free flight on the world engine (E6; E8b: the world's `flight` option, which the ride adapter sets from ?w3dfly=<m> with
// the dev hooks on, and which createFlightWorld always sets). The engine runs the same tick; this
// swaps what it moves and how it streams: the vehicle is FreeFlightVehicle, the stream policy PlaneStreamPolicy (the
// camera's ground point, rings by height), the rider rig leaves the scene, the camera is the plane's eye (at the pose,
// along heading + pitch, near plane 2 m, the far plane as the ride's), ride() steps the plane and never ends, and the
// race, the HUD, the opening and the ride's stats and telemetry hooks are not called (of the stats, data-cells-live and
// data-horizon are written here: the render tool waits on them). The world's own motion (traffic,
// trains, cyclists, the sky and the light) runs as in a ride. The route stays loaded; the plane takes off over startM at
// the asked height, heading along the route (with no route drawn, E8b: over the seed's point along its heading), and flies once the first ring stands (it is the loader here: ready, intro
// done, unpaused). E7a: "the first ring" is the plane policy's ReadyRule (its own first band and the horizon, the stream
// counts it), the load bar shows `fly done/total` of that band, `ready-by` says band or timeout (12 s, the last resort,
// on the frame clock). At take-off the fly panel (flight-buttons.ts: climb / sink, the data-fly line) shows and the
// controls hint rides on data-fly for 6 s. The demo diagnostics callback gets the vehicle, its input and the policy for the fly tool (the ride app puts them on window as __worldV2Fly).
//
// The frame path allocates nothing: the pose, the focus, the input are rewritten in place, the camera aimed by numbers.

import type { ControllerContext } from '@terrae/engine'
import { FreeFlightVehicle, flightInput, type FlightInput } from './free-flight'
import { PLANE_R0_NEAR_M, PlaneStreamPolicy } from './plane-stream-policy'
import { blankView, flightView, rigGround, type FlightRig } from './flight-rig'
import type { Pose } from '@terrae/engine'
import type { EngineFrame, GameHooks } from '@terrae/engine/simulation'
import { readyBy } from '@terrae/engine'
import { FLY_HINT_MS, FlightControls, flyHud } from './flight-input'
import { createFlyButtons } from './flight-buttons'

/** The plane's near plane, m (the far plane stays the ride's 125 km) */
export const FLY_NEAR_M = 2
/** The look target is this far along the view direction, m */
const AIM_M = 100
/**
 * E7a-2: while the band loads, one frame is drawn this often, ms (the loader's view moves little; in the browser render tool a
 * SwiftShader draw took 50-500 ms of the frame the stream and the far build need). The engine still ticks every frame.
 */
export const LOAD_DRAW_MS = 1000

/** The world's flight option (E8b): the plane instead of the bike */
export interface FlightOptions {
  /** The target height over the ground at take-off, m (the ride adapter's ?w3dfly value) */
  altitudeM: number
  /** The climb / sink buttons and the data-fly line over the canvas (default on; a game with its own HUD turns it off) */
  panel?: boolean
  /**
   * E8c: a game's own plane and camera (flight-rig.ts). The engine steps rig.vehicle, streams around its pose with the band
   * from rig.agl() and aims the camera with rig.aim(); the built-in controls are off. Absent: the free flight as before
   */
  rig?: FlightRig
}

export interface FreeFlightDeps extends ControllerContext {
  diagnostics?(api: unknown): void
  altitudeM: number
  panel: boolean
  rig?: FlightRig
  takeOff: Pick<Pose, 'pos' | 'heading'>
  liftAtReady?: boolean
}

export interface FreeFlight {
  /** The built-in plane (with a rig it stands still: the rig's vehicle flies) */
  readonly vehicle: FreeFlightVehicle
  readonly input: FlightInput
  readonly policy: PlaneStreamPolicy
  /** The keys and touch that feed `input` (a game with its own controls sets `controls.enabled = false`) */
  readonly controls: FlightControls
  readonly pose: Pose
  readonly hooks: GameHooks<never>
  /** The camera at the pose, the stream's centre and rings, the far rings, the HUD's position */
  place(): void
  /** One step of game time; never the route's end */
  step(sdt: number): false
  after(f: EngineFrame): void
  dispose(): void
}

const NO_HOOKS: GameHooks<never> = { placed: () => undefined, framed: () => {}, streamed: () => {}, beforeRender: () => {} }

const NO_BUTTONS = { label: undefined, show: () => undefined, dispose: () => undefined }

/** The free flight (the world builds it when its `flight` option is set; null without one is the ride as before) */
export function createFreeFlight(d: FreeFlightDeps): FreeFlight {
  const altitudeM = d.altitudeM
  const { camera, cells, far, hud, attr, control } = d
  const demAt = (x: number, z: number): number => {
    const h = d.demAt(x, z)
    return Number.isFinite(h) ? h : far.dem.heightAt(x, z, 10) ?? NaN
  }
  const vehicle = new FreeFlightVehicle({ altitudeM, demAt, groundY: d.takeOff.pos.y })
  vehicle.place(d.takeOff.pos.x, d.takeOff.pos.z, d.takeOff.heading, d.takeOff.pos.y)
  const rig = d.rig ?? null
  const pose = rig ? rig.vehicle.pose() : vehicle.pose()
  const input = flightInput()
  const policy = new PlaneStreamPolicy({ proj: d.proj, altitude: rig ? () => rig.agl() : () => vehicle.targetAgl, diet: d.diet, pop: d.pop, predict: d.predict, ...(d.r0Near ? { r0NearM: PLANE_R0_NEAR_M } : {}) })
  // Presses on the canvas, moves from the window: the stage captures the pointer (use-free-look.ts), see FlightControls
  const controls = new FlightControls(window, d.canvas, input, () => vehicle.targetAgl, window)
  // E8c: the rig's plane flies on the game's input; the camera is the rig's view
  const view = blankView()
  const groundAt = rigGround(d.ground.heightAt, demAt)
  if (rig) {
    controls.enabled = false
    rig.attach?.({ scene: d.scene ?? camera, proj: d.proj, ground: d.ground, groundAt, takeOff: { pos: { ...d.takeOff.pos }, heading: d.takeOff.heading } })
  }
  // The climb / sink buttons and the data-fly line, bottom-right over the canvas, shown once the plane flies
  // (none headless: the harness's canvas has no document, the panel is a browser-only dev aid)
  const host = d.canvas.parentElement
  const buttons = d.panel && host?.ownerDocument ? createFlyButtons(host, controls) : NO_BUTTONS
  d.rider.removeFromParent()
  camera.near = FLY_NEAR_M
  camera.updateProjectionMatrix()
  const hudAt = { at: -Infinity, hintUntil: -Infinity }
  let t0 = -1
  let loadDone = -1
  let loadTotal = -1
  let frameT = 0
  /** The loader's clock: the frame's, from the first frame (no extra clock read) */
  const elapsed = () => frameT - t0
  // hint(): the render tool re-arms the take-off hint for a page frame (WV2_PAGESHOT)
  const hint = () => {
    hudAt.hintUntil = frameT + FLY_HINT_MS
    hudAt.at = -Infinity
  }
  d.diagnostics?.({ vehicle, input, policy, controls, hint })

  /** E8c: the rig's camera; false = its view was not usable (the eye at the pose then) */
  const aimRig = (): boolean => {
    if (!rig) return false
    rig.aim(pose, view)
    if (!flightView(view)) return false
    camera.position.set(view.eye.x, view.eye.y, view.eye.z)
    camera.lookAt(view.target.x, view.target.y, view.target.z)
    if (view.roll !== 0) camera.rotateZ(-view.roll)
    const fov = view.fov
    if (fov !== undefined && Number.isFinite(fov) && Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = Math.min(120, Math.max(20, fov))
      camera.updateProjectionMatrix()
    }
    return true
  }
  const place = () => {
    const p = pose.pos
    const h = pose.heading
    const cp = Math.cos(pose.pitch)
    if (!aimRig()) {
      camera.position.set(p.x, p.y, p.z)
      camera.lookAt(p.x + Math.sin(h) * cp * AIM_M, p.y + Math.sin(pose.pitch) * AIM_M, p.z - Math.cos(h) * cp * AIM_M)
    }
    const f = policy.focus(pose)
    cells.setRings(policy.rings())
    cells.setRider(f.x, f.z, f.heading)
    cells.setLead(f.leadM)
    if (f.fresh) cells.setAhead(f.ahead, f.routeR1)
    far.setRider(f.x, f.z)
    hud.x = p.x
    hud.z = p.z
    hud.heading = h
    // The ground under the plane (the sun's shadow box and the sky centre on it, not on the eye 1.5 km up)
    if (!rig) hud.altitudeM = vehicle.groundY
    else {
      const g = groundAt(p.x, p.z)
      if (Number.isFinite(g)) hud.altitudeM = g
    }
  }

  const after = (f: EngineFrame) => {
    const stream = d.stream()
    if (t0 < 0) t0 = f.t
    frameT = f.t
    if (!stream.ready) {
      const c = stream.readyCount
      const done = Math.min(c.done, c.total)
      if (done !== loadDone || c.total !== loadTotal) {
        loadDone = done
        loadTotal = c.total
        d.opts.onLoad?.({ phase: done > 0 ? 'build' : 'terrain', done, total: c.total })
        attr.str('load', `fly ${done}/${c.total}`)
      }
      // The band stands (or the cell under the camera does, after the last resort)
      const by = readyBy(c, stream.readyRule.timeoutMs, elapsed)
      if (by !== null) {
        stream.markReady()
        if (d.liftAtReady) liftTakeOff()
        // Take-off: the panel shows, the controls hint rides on data-fly for FLY_HINT_MS
        buttons.show(true)
        hudAt.hintUntil = f.t + FLY_HINT_MS
        hudAt.at = -Infinity
        attr.str('ready-by', by)
        // The browser's load time, first flight frame to ready on the frame clock (the E7a gate reads it)
        attr.num('ready-ms', Math.round(elapsed()))
        attr.str('ready', '1')
        attr.str('intro', 'done')
        d.opts.onReady?.({ demShare: 1, osmOk: true })
        d.opts.onIntroDone?.()
        control.paused = false
      }
    }
    // The hooks the render tool waits on (the ride's stats write them; the plane does not run the ride's game)
    attr.num('cells-live', f.liveCore)
    attr.str('horizon', far.statsNow().horizon ? '1' : '0')
    attr.num('calls', d.draws.calls)
    attr.num('tris', d.draws.tris)
    if (!rig) flyHud(attr, vehicle, f.t, hudAt, buttons.label)
  }

  /** The take-off over the ground the band brought in, never under sea level (the seed line's DEM may be the sea floor) */
  const liftTakeOff = () => {
    const t = d.takeOff
    const g = groundAt(t.pos.x, t.pos.z)
    if (!Number.isFinite(g)) return
    const y = Math.max(0, g)
    if (rig) rig.takeOff?.({ pos: { x: t.pos.x, y, z: t.pos.z }, heading: t.heading })
    else vehicle.place(t.pos.x, t.pos.z, t.heading, y)
  }

  // While the band loads: one drawn frame every LOAD_DRAW_MS (the first one at once), every frame once ready
  let loadDrawAt = -Infinity
  const hooks: GameHooks<never> = {
    ...NO_HOOKS,
    framed: (f) => {
      if (d.stream().ready) return
      if (f.t - loadDrawAt >= LOAD_DRAW_MS) loadDrawAt = f.t
      else f.drawFrame = false
    },
  }
  return {
    vehicle, input, policy, controls, pose, hooks, place, after,
    step: (sdt) => {
      if (rig) {
        rig.vehicle.step(sdt, input, d.ground)
        return false
      }
      controls.update(sdt)
      vehicle.step(sdt, input, d.ground)
      return false
    },
    dispose: () => {
      controls.dispose()
      buttons.dispose()
      d.diagnostics?.(null)
    },
  }
}

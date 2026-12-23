// The plane game: a world from a seed (createFlightWorld) with the game's own plane and camera plugged in as a FlightRig,
// a course of rings, a timer, the crash and the respawn at the last ring passed. No DOM here (the headless smoke runs it
// under Node): controls.ts writes the stick, hud.ts reads snapshot().
//
// The flow: createFlightWorld builds the world paused; the engine's loader takes off when the plane's first band stands
// (onReady). From then the engine steps the rig's vehicle every frame, which is where the game runs (update): the
// autopilot if on, the plane, the rings, the crash. The course is lifted over the ground on the first steps (the far
// rings' DEM covers it by then); the timer starts at take-off and stops through the last ring.

import type { DataEndpoints, Pose, Vehicle, VehicleGround, VehicleInput } from '@terrae/engine'
import { createFlightWorld, type FlightRig, type FlightRigContext, type FlightWorld, type FlightWorldOptions, type WorldSeed } from '../flight'
import { ArcadePlane, planeBody, poseBody } from './arcade-plane'
import { ChaseRig } from './chase-rig'
import { CourseView, layoutCourse, liftCourse, throughRing, type Ring } from './course'

export type Phase = 'loading' | 'flying' | 'crashed' | 'finished'

/** After a crash, the respawn comes this much later, s */
export const RESPAWN_S = 2
export const DEFAULT_RINGS = 8
/** GL1: the stream's budget a frame while the game holds its start behind the loading screen, ms */
export const HOLD_LOAD_MS = 100

export interface GameOptions {
  seed: WorldSeed
  endpoints: DataEndpoints
  rings?: number
  /** The world's own options (light, season, detail, onLoad ...) */
  world?: Omit<FlightWorldOptions, 'rig' | 'onReady'>
  /** The plane took off (the band stands) */
  onReady?(): void
}

/** What the HUD shows */
export interface GameSnapshot {
  phase: Phase
  timeS: number
  ring: number
  rings: number
  crashes: number
  speedKmh: number
  altM: number
  aglM: number
  throttle: number
  /** The next ring: metres away and its bearing from the nose, rad (+ = right); NaN when none */
  nextM: number
  nextBearing: number
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)

export class PlaneGame {
  readonly plane = new ArcadePlane()
  readonly chase = new ChaseRig(this.plane)
  readonly rings: Ring[] = []
  phase: Phase = 'loading'
  timeS = 0
  /** The next ring's index (= rings passed) */
  next = 0
  crashes = 0
  /** The stick comes from the autopilot */
  autopilot = false
  /**
   * GL1: the load gate. Set by the page (WorldLoader.check): while it says false after the engine's ready, the plane stands
   * still in 'loading' (the stream goes on building around it and along its heading). Null = no gate (the headless smoke)
   */
  gate: (() => boolean) | null = null
  /** Dev: the autopilot pushes the nose down until the plane hits the ground */
  dive = false
  /** The take-off (the first respawn point), in the world's frame */
  private start = { x: 0, y: 0, z: 0, heading: 0 }
  private crashT = 0
  private readonly prev = { x: 0, y: 0, z: 0 }
  private ctx: FlightRigContext | null = null
  private course: CourseView | null = null
  private readonly body = planeBody()
  private fw: FlightWorld | null = null
  private readonly ringCount: number
  private readonly seedNum: number
  private readonly onCrash: Array<() => void> = []

  constructor(seed: WorldSeed, rings = DEFAULT_RINGS) {
    this.ringCount = rings
    this.seedNum = Math.round(seed.lat * 1e4) * 31 + Math.round(seed.lon * 1e4)
  }

  /** Builds the world at the seed with this game plugged in; resolves once the world is built (it then loads) */
  static async start(stage: HTMLElement, o: GameOptions): Promise<PlaneGame> {
    const game = new PlaneGame(o.seed, o.rings)
    game.fw = await createFlightWorld(stage, o.seed, o.endpoints, {
      panel: false,
      ...o.world,
      rig: game.rig(o.seed.altitude),
      onReady: () => {
        // The engine's band stands; with a gate the game waits in update() until the world is loaded
        if (!game.gate) game.takeOff()
        o.onReady?.()
      },
    })
    return game
  }

  get world(): FlightWorld | null {
    return this.fw
  }

  /** Called on each crash (the smoke counts them) */
  crashed(f: () => void): void {
    this.onCrash.push(f)
  }

  /** The FlightRig the engine flies: the plane steps the game, the chase camera aims */
  rig(altitude: number): FlightRig {
    const vehicle: Vehicle = {
      step: (dt: number, input: VehicleInput, ground: VehicleGround) => this.update(dt, input, ground),
      pose: (): Pose => this.plane.pose(),
    }
    return {
      vehicle,
      agl: () => (this.phase === 'loading' ? altitude : Math.max(0, this.plane.agl)),
      aim: (pose, out) => {
        this.chase.aim(pose, out)
        poseBody(this.body, this.plane)
      },
      attach: (ctx) => {
        this.ctx = ctx
        this.plane.groundAt = ctx.groundAt
        const t = ctx.takeOff
        this.start = { x: t.pos.x, y: t.pos.y + altitude, z: t.pos.z, heading: t.heading }
        this.plane.place(this.start.x, this.start.y, this.start.z, this.start.heading)
        this.rings.push(...layoutCourse(t.pos.x, t.pos.z, t.heading, this.ringCount, this.seedNum))
        this.course = new CourseView(this.rings)
        ctx.scene.add(this.course.group, this.body)
        poseBody(this.body, this.plane)
      },
      // The band stands: the engine's take-off over the ground it brought in (never under sea level)
      takeOff: (t) => {
        this.start.y = t.pos.y + altitude
        this.plane.place(this.start.x, this.start.y, this.start.z, this.start.heading)
      },
    }
  }

  /** Back to the start: rings, timer and crashes reset */
  restart(): void {
    this.next = 0
    this.timeS = 0
    this.crashes = 0
    this.dive = false
    this.respawnAt(this.start.x, this.start.y, this.start.z, this.start.heading)
    if (this.phase !== 'loading') this.phase = 'flying'
  }

  snapshot(out: GameSnapshot): GameSnapshot {
    const p = this.plane.live
    out.phase = this.phase
    out.timeS = this.timeS
    out.ring = this.next
    out.rings = this.rings.length
    out.crashes = this.crashes
    out.speedKmh = p.speed * 3.6
    out.altM = p.pos.y
    out.aglM = this.plane.agl
    out.throttle = this.plane.stick.throttle
    const n = this.rings[this.next]
    out.nextM = n?.lifted ? Math.hypot(n.x - p.pos.x, n.y - p.pos.y, n.z - p.pos.z) : Number.NaN
    out.nextBearing = n ? wrap(Math.atan2(n.x - p.pos.x, -(n.z - p.pos.z)) - p.heading) : Number.NaN
    return out
  }

  dispose(): void {
    this.fw?.dispose()
    this.fw = null
  }

  private takeOff(): void {
    if (this.phase !== 'loading') return
    this.phase = 'flying'
    this.chase.snap()
    this.fw?.holdLoad(0)
  }

  /** One game step (the engine calls it as the vehicle's step, unpaused only) */
  private update(dt: number, input: VehicleInput, ground: VehicleGround): void {
    const ctx = this.ctx
    if (this.phase === 'loading' && (!this.gate || this.gate())) this.takeOff()
    if (ctx && this.rings.some((r) => !r.lifted)) liftCourse(this.rings, ctx.groundAt)
    if (this.phase === 'loading') {
      // GL1: held at the start until the world is loaded: the plane does not move, the course is laid and drawn, and the
      // stream keeps the loading screen's budget (the band stood, the engine would drop to the frame's spare time)
      this.fw?.holdLoad(HOLD_LOAD_MS)
      this.course?.update(this.rings, this.next, ctx?.groundAt ?? (() => Number.NaN))
      return
    }
    if (this.phase === 'crashed') {
      this.crashT += dt
      this.timeS += dt
      if (this.crashT >= RESPAWN_S) this.respawn()
      this.course?.update(this.rings, this.next, ctx?.groundAt ?? (() => Number.NaN))
      return
    }
    if (this.autopilot || this.dive) this.pilot()
    const p = this.plane.live.pos
    this.prev.x = p.x
    this.prev.y = p.y
    this.prev.z = p.z
    this.plane.step(dt, input, ground)
    if (this.phase === 'flying') this.timeS += dt
    const ring = this.rings[this.next]
    if (ring && this.phase === 'flying' && throughRing(ring, this.prev, p)) {
      this.next++
      if (this.next >= this.rings.length) this.phase = 'finished'
    }
    if (this.plane.crashed) {
      this.crashes++
      this.crashT = 0
      this.dive = false
      if (this.phase === 'flying') this.phase = 'crashed'
      else this.respawnAt(this.start.x, this.start.y, this.start.z, this.start.heading)
      for (const f of this.onCrash) f()
    }
    this.course?.update(this.rings, this.next, ctx?.groundAt ?? (() => Number.NaN))
  }

  /** Respawn at the last ring passed (or the start), facing the next one */
  private respawn(): void {
    const last = this.rings[this.next - 1]
    const nxt = this.rings[this.next]
    const from = last?.lifted ? { x: last.x, y: last.y, z: last.z } : this.start
    const heading = nxt ? Math.atan2(nxt.x - from.x, -(nxt.z - from.z)) : this.start.heading
    this.respawnAt(from.x, from.y, from.z, heading)
    this.phase = 'flying'
  }

  private respawnAt(x: number, y: number, z: number, heading: number): void {
    this.plane.place(x, y, z, heading)
    this.chase.snap()
  }

  /** The autopilot: bank toward the next ring, climb or dive to its height, keep off the ground */
  private pilot(): void {
    const plane = this.plane
    const s = plane.stick
    const p = plane.live
    if (this.dive) {
      s.roll = clamp(-plane.roll * 2, -1, 1)
      s.pitch = -1
      s.throttle = 1
      s.boost = false
      return
    }
    const ring = this.rings[this.next] ?? this.rings[this.rings.length - 1]
    if (!ring?.lifted) {
      s.roll = clamp(-plane.roll * 2, -1, 1)
      s.pitch = clamp((0.05 - p.pitch) * 3, -1, 1)
      return
    }
    // Aim at a point on the ring's axis a little before it, so the plane comes through square
    const lead = Math.min(250, Math.hypot(ring.x - p.pos.x, ring.z - p.pos.z) * 0.4)
    const ax = ring.x - ring.nx * lead
    const az = ring.z - ring.nz * lead
    const err = wrap(Math.atan2(ax - p.pos.x, -(az - p.pos.z)) - p.heading)
    const bankWant = clamp(err * 2.5, -1.15, 1.15)
    s.roll = clamp((bankWant - plane.roll) * 2.5, -1, 1)
    const d = Math.max(60, Math.hypot(ring.x - p.pos.x, ring.z - p.pos.z))
    let pitchWant = clamp(Math.atan2(ring.y - p.pos.y, d), -0.45, 0.45)
    if (plane.agl < 80) pitchWant = Math.max(pitchWant, 0.3)
    s.pitch = clamp((pitchWant - p.pitch) * 3, -1, 1)
    s.throttle = 0.6
    s.boost = false
  }
}

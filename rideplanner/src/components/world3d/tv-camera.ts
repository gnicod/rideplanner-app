import { timeTrialMoment } from '../../lib/race/player-camera'
// TV cameras while riding (world-scene.ts): the shot director (lib/world3d/tv-director.ts) cuts to
// a helicopter, drone or moto shot (lib/world3d/tv-shots.ts) at a good moment, and this
// runs it: plans it where the world can show it (the close shots on built ground; the helicopters
// off the corridor too, over the far layer, on the side with the best backdrop, oblique with the
// skyline in the top of the frame, or not at all; a clear view of the rider, no house or tree in
// the way), poses the camera each frame with the clearance kept smooth, frames
// the rider's race group or the break, and blends back to the rider camera at the end. A tap or
// a camera key cuts back at once (interrupt). The canvas says which camera is on (data-camera:
// rider, tv-heli-track, tv-heli-orbit, tv-drone-reveal, tv-moto).
// Review: ?w3dtv=<kind>[:<progress 0..1>] holds that shot (w3d-shots frames; the framing at that
// progress, reduced motion or not); canvas data-tv-plan says what the helicopter planner chose.

import type { TvHud } from '../../../packages/terrae-cycling'
import { bearingAt, type FlyoverRoute } from '../../lib/flyover-camera'
import type { Vec3 } from '@terrae/engine/environment'
import { damp, easeOut, frameSkyline, lerp, lerpVec, sightBlocked, skylineAngle } from '../../lib/world3d/camera-rig'
import { MotoMotion } from '../../lib/world3d/moto-motion'
import { racerPose, type RaceRacerPosition } from '../../lib/world3d/ghost-riders'
import { findHairpins } from '../../lib/world3d/hairpins'
import type { Summit, Stretch } from '@terrae/engine/landscape'
import { gradeAt, tangentAt, trackAt, type Track } from '@terrae/engine/routes'
import { BLEND_BACK_S, chooseShot, effortSurge, raceCueAction, scoreShots, SHOT_KINDS, ShotDirector, type SceneAhead, type ShotKind, type TvPick } from '../../lib/world3d/tv-director'
import { AERIAL, CLEAR_M, clearPose, coveredAhead, gapCaption, heliGeometry, heliViewScore, raceCameraRider, trackingYaw, raceGroupShot, raceGroups, REACH_M, raceTrackingPose, sceneAhead, shotPose, WIDE_RIDER_Y, WIDE_SKY_Y, type HeliSpot, type Pose, type RaceGroupShot, type ShotPlan } from '../../lib/world3d/tv-shots'

export type { TvHud } from '../../../packages/terrae-cycling'

/** A helicopter spot looking toward the far landmark within 30 degrees gets up to this much score (heliViewScore runs 0 to about 5) */
const LANDMARK_RAD = (30 * Math.PI) / 180
const LANDMARK_BONUS = 1.5

export interface TvDeps {
  track: Track
  fly: FlyoverRoute | null
  summits: readonly Summit[]
  /** World v2 (J13): a far landmark (the highest R3 peak, else the nearest city block); a helicopter spot looking toward it within 30 degrees scores higher */
  landmark?: (x: number, z: number) => { x: number; z: number } | null
  /** Bridges and tunnels on our road (live: chunks add them as they build) */
  stretches: readonly Stretch[]
  /** Town entries of the live chunks, metres along */
  townS: () => readonly number[]
  /** Avalanche galleries over our road, metres along (the OSM extras, once they land) */
  galleries: () => ReadonlyArray<{ s0: number; s1: number }>
  /** Ground height (any source: live grid, DEM, road) */
  groundY: (x: number, z: number) => number
  /** Height of the live chunks' ground only, null off the built ground (the close cameras stay on it) */
  liveHeight: (x: number, z: number) => number | null
  /**
   * The terrain's height anywhere the world has heights: the live chunks, then the DEM tiles out to
   * the far layer and the horizon ring; null off every tile (the helicopters' clearance and skyline)
   */
  terrainY: (x: number, z: number) => number | null
  /** The world draws ground at (x, z): a live chunk or the far layer (a helicopter may sit there) */
  shownAt: (x: number, z: number) => boolean
  /** Share of the way a→b clear of houses and tree crowns (1 = clear) */
  clearFraction: (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => number
  /** A lake or the sea at (x, z) */
  waterAt: (x: number, z: number) => boolean
  /** The side traffic keeps to (+1 right) */
  laneSide: () => 1 | -1
  canvas: HTMLCanvasElement
}

export interface TvFrame {
  dt: number
  /** Metres along, m/s */
  s: number
  v: number
  /** The rider's position */
  rider: Vec3
  /** Riding now (not paused, not finished, not waiting for the ground) */
  riding: boolean
  /** Something else holds the camera (free look, podium, review camera): no shot */
  held: boolean
  low: boolean
  still: boolean
  aspect: number
  /** The racers this frame (null without a race) and the rider's power */
  timeTrial?: boolean
  timeChecks?: readonly { atM: number }[]
  racers: readonly RaceRacerPosition[] | null
  powerW: number
  /** Clearance above the wheels between the player and the camera. */
  chaseSlope?: number
  /** The rider camera this frame (the blend back goes to it) */
  riderPos: Vec3
  riderLook: Vec3
  riderFov: number
}

export interface TvCamera {
  setPick(p: TvPick): void
  /** The race asks for the rider's full attention (attack, sprint, finale, countdown) */
  setBusy(b: boolean): void
  /** A tap or a camera key: back to the rider at once, no shot for 2 min. True when a shot was on */
  interrupt(): boolean
  /** Test and review hook: a shot now (refused with TV cameras off, in a tunnel or racing hard) */
  force(kind: ShotKind): boolean
  /**
   * "TV camera now" (a rider's button, e.g. a Zwift Click key): the shot that suits the road ahead,
   * now. Refused (false) with TV cameras off, in a tunnel, racing hard, or where no shot fits
   */
  now(): boolean
  /** The camera for this frame, or null for the rider camera */
  frame(f: TvFrame): Pose | null
  duelActive(): boolean
  hud(): TvHud | null
}

type Focus = 'rider' | 'group' | 'break' | 'selected'
interface TvSubject {
  groupId?: number
  at: Vec3
  s: number
  spread: number
  focus: Focus
  gapM: number
  /** Actual simulated gap to the player when race metadata is available. */
  gapS: number | null
}
/** A close shot whose camera must climb more than this over its pose for a clear view is not taken */
const MAX_LIFT_M = 90
/** A helicopter climbs at most this over its spot to clear the terrain (more steepens the angle toward a map view) */
const HELI_LIFT_M = 30
/** The helicopter's wide frame may be this tall at most, degrees (wider: the view looks into a slope, the rider lost) */
const WIDE_FOV_MAX = 44
/** Share of a helicopter's sight line to the rider that must be clear of houses and crowns (a crown edge over a small far rider is fine) */
const HELI_CLEAR = 0.95
/** Where a plan checks the shot: its start, middle and end */
const PLAN_KEYS = [0, 0.5, 1] as const

/** Review: ?w3dtv=heli-track:0.5 holds a shot; heli-track:0.5@5;moto@9 picks the shot by the km nearest the rider */
const REVIEW = (() => {
  if (typeof window === 'undefined') return null
  const v = new URLSearchParams(window.location.search).get('w3dtv')
  if (!v) return null
  const list = v.split(';').map((e) => {
    const [head, km] = e.split('@')
    const [kind, k] = head.split(':')
    return { kind: kind as ShotKind, k: Math.max(0, Math.min(1, Number(k ?? 0.5) || 0)), km: km === undefined ? null : Number(km) }
  }).filter((e) => (SHOT_KINDS as readonly string[]).includes(e.kind))
  return list.length ? list : null
})()
const reviewAt = (s: number) => REVIEW && REVIEW.reduce((a, e) => (e.km !== null && (a.km === null || Math.abs(e.km * 1000 - s) < Math.abs(a.km * 1000 - s)) ? e : a))

export function createTvCamera(d: TvDeps, pick: TvPick, tvAlways?: () => boolean): TvCamera {
  const frequency = (p: TvPick) => p === 'often' && tvAlways?.() ? 'always' : p
  const director = new ShotDirector(REVIEW ? 'often' : frequency(pick))
  // Every hairpin (climbing or descending: both are scenic from the air), found the first time a shot is due
  let pins: number[] | null = null
  const hairpinS = (): number[] => (pins ??= findHairpins(d.track, { minGrade: -1, summits: [...d.summits] }).map((h) => h.s))
  const summitS = d.summits.map((t) => t.s)
  let clock = 0
  let lastCue: NonNullable<RaceRacerPosition['cameraCue']> | undefined
  let nextCut = 0
  let autoGroup: number | undefined
  let busy = false
  let avgW = 0
  let rearFirst = true
  let plan: ShotPlan | null = null
  let focus: Focus = 'rider'
  let gap: string | null = null
  /** The clearance lift, smoothed (the hard minimum over the ground is never smoothed) */
  let liftY = 0
  let liftFresh = true
  let sightAt = 0
  /** What the road ahead offers, read at most once a second while a shot is due */
  let ahead: { at: number; s: number; val: SceneAhead } | null = null
  let blocked = 0
  /** The blend back: from this pose, over BLEND_BACK_S */
  let blendFrom: Pose | null = null
  let blendK = 1
  let last: Pose | null = null
  let lastFrame: TvFrame | null = null
  /** Review: the kind asked for (Low detail may have swapped it for a close one) */
  let reviewKind: ShotKind | null = null
  const setCam = (c: string) => {
    if (d.canvas.dataset.camera !== c) d.canvas.dataset.camera = c
  }
  setCam('rider')

  /**
   * The heading at s: the helicopters on the flyover's smoothed 1.5 km bearing (the road's tangent
   * without it); the close shots on the road itself (a hairpin turns them with the rider, like the chase camera)
   */
  const heading = (s: number, kind: ShotKind): [number, number] => {
    if (kind === 'moto') return tangentAt(d.track, s + 4, 10)
    if (kind === 'drone-reveal') return tangentAt(d.track, s + 10, 30)
    if (d.fly) {
      const b = (bearingAt(d.fly, s) * Math.PI) / 180
      return [Math.sin(b), -Math.cos(b)]
    }
    return tangentAt(d.track, s, 60)
  }
  const covers = (): ReadonlyArray<{ s0: number; s1: number }> => [...d.stretches.filter((st) => st.kind === 'tunnel'), ...d.galleries()]
  const coveredFor = (s: number, v: number, dur: number) => coveredAhead(s, Math.max(150, v * dur + 120), covers())

  const fromGroup = (g: RaceGroupShot, focus: Focus, y?: number): TvSubject => {
    const s = (g.s0 + g.s1) / 2
    const c = trackAt(d.track, s)
    return { groupId: g.id, at: { x: c.x, y: y ?? c.y, z: c.z }, s, spread: g.s1 - g.s0, focus, gapM: 0, gapS: Math.abs(g.gapToPlayerS) }
  }

  /** Who the shot frames: a selected simulated group, the rider's group, the break, or the rider. */
  const subjectOf = (f: TvFrame, kind: ShotKind): TvSubject => {
    const rider: TvSubject = { at: f.rider, s: f.s, spread: 0, focus: 'rider', gapM: 0, gapS: null }
    if (f.racers && f.racers.length && (kind === 'heli-track' || kind === 'heli-orbit')) {
      const focusId = f.racers.find((r) => r.focusGroupId !== undefined && r.focusGroupId !== null)?.focusGroupId ?? autoGroup ?? null
      if (focusId !== null) {
        const selected = raceGroupShot(f.racers, f.s, (g) => g.id === focusId)
        if (selected) return fromGroup(selected, selected.label === 'break' ? 'break' : 'selected')
        // The hook clears an out-of-range pick; until then, keep the automatic framing.
      }
      if (f.racers.some((r) => r.raceGroup)) {
        if (focus === 'break') {
          const front = raceGroupShot(f.racers, f.s, (g) => g.label === 'break')
          if (front) return fromGroup(front, 'break')
        }
        const ours = raceGroupShot(f.racers, f.s, (g) => g.isPlayer)
        return ours && ours.n > 1 ? fromGroup(ours, 'group', f.rider.y) : rider
      }
      // Workout pacers and other racers without race metadata keep the distance-based framing.
      const { ours, front } = raceGroups(f.racers.map((r) => r.distanceM), f.s)
      if (focus === 'break' && front && front.s0 - f.s > 40 && front.s0 - f.s < 380) {
        const s = (front.s0 + front.s1) / 2
        const c = trackAt(d.track, s)
        return { at: c, s, spread: front.s1 - front.s0, focus: 'break', gapM: front.s0 - ours.s1, gapS: null }
      }
      if (ours.n > 1) {
        const s = (ours.s0 + ours.s1) / 2
        const c = trackAt(d.track, s)
        return { at: { x: c.x, y: f.rider.y, z: c.z }, s, spread: ours.s1 - ours.s0, focus: 'group', gapM: 0, gapS: null }
      }
    }
    return rider
  }

  /**
   * Where the world can show this shot; null when it cannot. The helicopters: planHeli. The
   * others: built ground and a clear view, the least climb
   */
  const planShot = (kind: ShotKind, seed: number, dur: number, f: TvFrame): ShotPlan | null => {
    if (kind === 'heli-track' || kind === 'heli-orbit') return planHeli(kind, seed, dur, f)
    const candidates: ShotPlan[] = []
    const sides: Array<1 | -1> = kind === 'moto' ? [(-d.laneSide()) as 1 | -1] : seed < 0.5 ? [1, -1] : [-1, 1]
    for (const side of sides) {
      candidates.push({ kind, side, anchor: null, a0: 0, seed })
    }
    let best: { p: ShotPlan; score: number } | null = null
    for (const p of candidates) {
      const lift = fits(p, dur, f)
      if (lift === null) continue
      if (!best || -lift > best.score + 0.01) best = { p, score: -lift }
    }
    return best?.p ?? null
  }

  /** The subject (the rider) at the shot's start, middle and end, if it rides on at today's speed */
  const subjectsAhead = (f: TvFrame, dur: number): Vec3[] => {
    const y0 = trackAt(d.track, f.s).y
    return PLAN_KEYS.map((k) => {
      const c = trackAt(d.track, Math.min(d.track.total - 1, f.s + f.v * dur * k))
      return { x: c.x, y: f.rider.y + c.y - y0, z: c.z }
    })
  }

  /**
   * The helicopters' spot, chosen for the backdrop like a broadcast: sixteen directions round the
   * rider at three distances, each at the shot's angle down (tv-shots.ts heliGeometry). A spot is
   * kept when, at the shot's start, middle and end: the world draws ground under the helicopter
   * and between it and the rider (a live chunk or the far layer: it may sit off the built
   * corridor), it clears that terrain by CLEAR_M with at most HELI_LIFT_M of climb (more would
   * steepen the angle toward a map view), the terrain hides no part of the rider, and the skyline
   * fits the top of a frame no wider than WIDE_FOV_MAX (wider means the view looks into a slope:
   * no sky). The best backdrop wins (heliViewScore: peaks and water behind the rider, the rider
   * not too small), then houses and crowns must leave the view clear. Null: no scenic oblique view
   * here, and the helicopter is skipped rather than shooting top down
   */
  const planHeli = (kind: 'heli-track' | 'heli-orbit', seed: number, dur: number, f: TvFrame): ShotPlan | null => {
    const t0 = performance.now()
    const dir = heading(f.s, kind)
    const side: 1 | -1 = seed < 0.5 ? 1 : -1
    const g = heliGeometry(kind, seed, f.aspect)
    const subs = subjectsAhead(f, dur)
    const ground = d.groundY
    const found: Array<{ p: ShotPlan; score: number; poses: Vec3[]; note: string }> = []
    let tried = 0
    // The orbit may turn either way round the rider (a slope often blocks one way)
    const turns: Array<1 | -1> = kind === 'heli-orbit' ? [side, (-side) as 1 | -1] : [side]
    for (const m of [0.8, 1, 1.3]) {
      for (let j = 0; j < 16 * turns.length; j++) {
        tried++
        const az = ((j % 16) * Math.PI) / 8 + seed * 0.37
        const spot: HeliSpot = { az, dist: g.dist * m, up: g.dist * m * Math.tan(g.dep), sky: [0, 0, 0] }
        const p: ShotPlan = { kind, side: turns[Math.floor(j / 16)], anchor: null, a0: az, seed, heli: spot }
        const poses = PLAN_KEYS.map((k, n) => shotPose(p, { k, tSec: dur * k, subject: subs[n], dir, aspect: f.aspect, still: f.still && !REVIEW }).pos)
        let lift = 0
        let ok = true
        for (const q of poses) {
          if (d.terrainY(q.x, q.z) === null) ok = false
          else lift = Math.max(lift, ground(q.x, q.z) + CLEAR_M[kind] - q.y)
        }
        if (!ok || lift > HELI_LIFT_M) continue
        lift = Math.max(0, lift)
        for (const q of poses) q.y += lift
        // The ground the frame sees under and in front of the helicopter is drawn, the rider in sight
        for (let n = 0; n < poses.length && ok; n++) {
          const q = poses[n]
          const s = subs[n]
          for (const t of [0, 0.25, 0.5, 0.75]) if (!d.shownAt(lerp(q.x, s.x, t), lerp(q.z, s.z, t))) ok = false
          if (ok && sightBlocked(ground, q, { x: s.x, y: s.y + 1.2, z: s.z }, { marginM: 3, samples: 40 })) ok = false
        }
        if (!ok) continue
        // The skyline behind the rider from each spot, and the wide frame it asks for
        const sky: number[] = []
        let fov = 0
        let d3 = 0
        for (let n = 0; n < poses.length && ok; n++) {
          const q = poses[n]
          const s = subs[n]
          const hd = Math.hypot(s.x - q.x, s.z - q.z) || 1
          const ux = (s.x - q.x) / hd
          const uz = (s.z - q.z) / hd
          // The middle reading looks a little to each side too (a peak just off the centre counts half)
          let el = skylineAngle(q, ux, uz, hd + 60, d.terrainY)
          if (n === 1) {
            const c = Math.cos(0.07)
            const sn = Math.sin(0.07)
            const side2 = Math.max(skylineAngle(q, ux * c - uz * sn, uz * c + ux * sn, hd + 60, d.terrainY), skylineAngle(q, ux * c + uz * sn, uz * c - ux * sn, hd + 60, d.terrainY))
            el = Math.max(el, (el + side2) / 2)
          }
          sky.push(el)
          const fr = frameSkyline(Math.atan2(s.y + 0.9 - q.y, hd), el, WIDE_RIDER_Y, WIDE_SKY_Y)
          if (fr.fov > WIDE_FOV_MAX) ok = false
          if (n === 1) {
            fov = fr.fov
            d3 = Math.hypot(hd, q.y - s.y)
          }
        }
        if (!ok) continue
        // Water in the view: from under the helicopter to 4 km past the rider
        let water = 0
        const q = poses[1]
        const s = subs[1]
        for (const t of [0.2, 0.5, 0.8, 1.6, 2.5, 4, 6, 9]) if (d.waterAt(lerp(q.x, s.x, t), lerp(q.z, s.z, t))) water++
        spot.up += lift
        spot.sky = [sky[0], sky[1], sky[2]]
        let score = heliViewScore({ sky: sky[1], fov, distM: d3, water, liftM: lift })
        let toward = ''
        const lm = d.landmark ? d.landmark(s.x, s.z) : null
        if (lm) {
          const hd = Math.hypot(s.x - q.x, s.z - q.z) || 1
          const bearing = Math.atan2(lm.z - s.z, lm.x - s.x)
          let off = Math.abs(Math.atan2((s.z - q.z) / hd, (s.x - q.x) / hd) - bearing)
          if (off > Math.PI) off = 2 * Math.PI - off
          if (off <= LANDMARK_RAD) {
            score += LANDMARK_BONUS * (1 - off / LANDMARK_RAD)
            toward = ` toward=${((off * 180) / Math.PI).toFixed(0)}`
          }
        }
        found.push({ p, score, poses, note: `d=${Math.round(spot.dist)}${toward} up=${Math.round(spot.up)} dep=${((Math.atan2(spot.up, spot.dist) * 180) / Math.PI).toFixed(1)} sky=${((sky[1] * 180) / Math.PI).toFixed(1)} fov=${fov.toFixed(1)} water=${water} score=${score.toFixed(2)}` })
      }
    }
    found.sort((a, b) => b.score - a.score)
    // Review: how many kept views had water in them
    const wet = found.filter((c) => !c.note.includes('water=0 ')).length
    let pick: (typeof found)[number] | null = null
    for (const c of found.slice(0, 6)) {
      // The orbit's wide is on the place (a house may hide the small rider then): only its push in at the end needs the rider in clear view
      const clear = c.poses.every((q, n) => (kind === 'heli-orbit' && n < 2) || d.clearFraction(subs[n].x, subs[n].y + 1.2, subs[n].z, q.x, q.y, q.z) >= HELI_CLEAR)
      if (clear) {
        pick = c
        break
      }
    }
    const ms = performance.now() - t0
    d.canvas.dataset.tvPlan = pick ? `${kind} ${pick.note} ok=${found.length}/${tried} wet=${wet} ms=${ms.toFixed(0)}` : `${kind} none ok=${found.length}/${tried} ms=${ms.toFixed(0)}`
    return pick?.p ?? null
  }

  /**
   * The shot's poses at its start, middle and end are on built ground, clear of the terrain, houses
   * and crowns: the most it has to climb for that (metres), null when it cannot (the close shots)
   */
  const fits = (p: ShotPlan, dur: number, f: TvFrame): number | null => {
    let most = 0
    const dir = heading(f.s, p.kind)
    const subs = subjectsAhead(f, dur)
    for (let n = 0; n < PLAN_KEYS.length; n++) {
      const k = PLAN_KEYS[n]
      const at = subs[n]
      const raw = shotPose(p, { k, tSec: dur * k, subject: at, dir, aspect: f.aspect, still: f.still })
      if (d.liveHeight(raw.pos.x, raw.pos.z) === null) return null
      const safe = clearPose(p.kind, raw, at, d.groundY)
      if (!safe || safe.pos.y - raw.pos.y > MAX_LIFT_M) return null
      most = Math.max(most, safe.pos.y - raw.pos.y)
      const hy = at.y + 1.2
      if (d.clearFraction(at.x, hy, at.z, safe.pos.x, safe.pos.y, safe.pos.z) < 0.995) return null
    }
    return most
  }

  let trackedRacer: number | undefined
  let yaw: number | undefined
  let framedSpread: number | undefined
  const begin = (f: TvFrame): boolean => {
    trackedRacer = undefined
    yaw = undefined
    framedSpread = undefined
    const shot = director.shot
    if (!shot) return false
    // The helicopter now and then shows the break instead (a race with one ahead)
    focus = 'rider'
    if (f.racers && shot.kind === 'heli-track' && shot.seed > 0.55) {
      if (f.racers.some((r) => r.raceGroup)) {
        const front = raceGroupShot(f.racers, f.s, (g) => g.label === 'break')
        if (front && front.s0 - f.s > 40 && front.s0 - f.s < 380) focus = 'break'
      } else {
        const { front } = raceGroups(f.racers.map((r) => r.distanceM), f.s)
        if (front && front.s0 - f.s > 40 && front.s0 - f.s < 380) focus = 'break'
      }
    }
    const p: ShotPlan | null = f.racers
      ? { kind: shot.kind, side: d.laneSide() === 1 ? -1 : 1, anchor: null, a0: 0, seed: shot.seed }
      : planShot(shot.kind, shot.seed, shot.dur, f)
    if (!p) {
      director.cancel(clock)
      return false
    }
    // Keep the grid shot and workout pacers on the original shoulder camera.
    if (p.kind === 'moto' && f.s >= 40 && (f.timeTrial || f.racers?.some(r => r.raceGroup || r.cadence !== undefined))) {
      const grade = gradeAt(d.track, f.s)
      const nearby = f.racers?.some(r => !r.still && Math.abs(r.distanceM - f.s) < 10)
      p.moto = grade <= -0.035 ? 'rear' : f.timeTrial ? (rearFirst ? 'rear' : 'front') : grade >= 0.06 ? 'climb' : nearby ? 'side'
        : f.racers?.every(r => r.distanceM < f.s) ? 'solo' : 'front'
      if (f.timeTrial) rearFirst = p.moto !== 'rear'
      p.motion = new MotoMotion(f.v)
    }
    plan = p
    liftY = 0
    liftFresh = true
    blocked = 0
    blendK = 1
    blendFrom = null
    return true
  }

  const stop = (blend: boolean) => {
    plan = null
    gap = null
    blendFrom = blend && last ? last : null
    blendK = blendFrom ? 0 : 1
    last = null
    setCam('rider')
  }

  return {
    setPick: (p) => {
      if (REVIEW) return
      if (director.setPick(frequency(p), clock)) stop(false)
    },
    setBusy: (b) => { busy = b },
    interrupt: () => {
      if (REVIEW) return false
      // Only a shot on (or its blend back) is taken back: a tap on the rider camera changes nothing
      const on = !!director.shot || blendK < 1
      if (!on) return false
      director.interrupt(clock)
      if (plan) stop(false)
      blendK = 1
      blendFrom = null
      return on
    },
    force: (kind) => {
      const f = lastFrame
      if (!f) return false
      const shot = director.force(kind, { t: clock, covered: coveredFor(f.s, f.v, 15), busy: busy && director.pick !== 'always', low: f.low })
      if (!shot) return false
      return begin(f)
    },
    now: () => {
      const f = lastFrame
      if (!f || director.pick === 'off' || !f.riding || f.held) return false
      const focused = f.racers?.some((r) => r.focusGroupId !== undefined && r.focusGroupId !== null)
      // Low detail has no helicopter shots; do not start a close shot that cannot frame the group.
      if (focused && f.low) return false
      const scene = sceneAhead({ track: d.track, s: f.s, hairpinS: hairpinS(), summitS, townS: d.townS(), bridges: d.stretches.filter((st) => st.kind === 'bridge'), waterAt: d.waterAt, heightAt: d.groundY })
      const kind = focused ? 'heli-track' : chooseShot(scoreShots(scene, f.low, director.last), Math.random)
      if (!kind || !director.force(kind, { t: clock, covered: coveredFor(f.s, f.v, 15), busy: busy && director.pick !== 'always', low: f.low })) return false
      return begin(f)
    },
    duelActive: () => !!plan && !lastFrame?.low && !!lastFrame?.racers?.[0]?.cameraCue?.duel,
    hud: () => (plan ? { kind: plan.kind, gap } : null),
    frame: (f) => {
      lastFrame = f
      if (f.riding) clock += f.dt
      // A ~20 s moving average of the power: an attack is well over it
      avgW = avgW ? avgW + (f.powerW - avgW) * damp(1 / 20, f.dt) : f.powerW
      const timing = !!f.timeTrial && timeTrialMoment(f.s, f.v, d.track.total, f.timeChecks)
      const personal = timing || f.racers?.[0]?.playerMoment === true
      const racing = director.pick !== 'always' && (busy || personal || (!!f.racers && effortSurge(f.powerW, avgW)))
      const want = reviewAt(f.s)
      if (want && director.shot && reviewKind !== want.kind) {
        director.cancel(clock)
        stop(false)
      }
      if (want && !director.shot && !f.held) {
        reviewKind = want.kind
        if (director.force(want.kind, { t: clock, covered: false, busy: false, low: f.low })) begin(f)
      }
      if (!REVIEW) {
        // Paused, finished, or the camera is someone else's: no shot (one on ends at once)
        if ((!f.riding || f.held) && director.shot) {
          director.interrupt(clock)
          director.quietUntil = clock
          if (director.pick === 'always') director.nextAt = clock
          stop(false)
        }
        if (f.riding && !f.held) {
          // A single cut on a new race story. Respect camera opt-out, manual interrupts and safe placement.
          const cue = f.racers?.[0]?.cameraCue
          const finish = f.racers?.[0]?.finishCameraM
          // A close rear quarter keeps the avatar and the road in view.
          // In occasional mode without the TV overlay, stay on the
          // normal rider camera. Always respect taps and manual focus.
          const holdMoto = timing || cue?.title === 'lineApproach' || cue?.title === 'playerAction'
            || (personal && director.pick === 'always') || (finish !== undefined && finish - f.s <= f.v * 4)
          if (!director.shot || holdMoto) autoGroup = undefined
          const changed = cue && (cue.title !== lastCue?.title || cue.group !== lastCue?.group)
          let deferred = director.pick === 'always' && !!changed && !holdMoto && clock < nextCut && clock >= director.quietUntil
          if (!holdMoto && changed && (!director.shot || director.pick === 'always') && clock >= Math.max(nextCut, director.quietUntil)) {
            const kind = cue.group != null && !f.low ? 'heli-track'
              : cue.title === 'profile' ? 'drone-reveal' : cue.title === 'climb' ? 'moto'
              : cue.title === 'sprint' ? 'moto' : cue.title === 'summit' ? 'drone-reveal'
              : cue.title === 'rider' || cue.title === 'attack' ? 'moto' : null
            const action = kind && raceCueAction(director.shot, kind, clock, cue.group !== autoGroup)
            deferred = action === 'defer'
            if (kind && action === 'cut' && director.force(kind, { t: clock, covered: coveredFor(f.s, f.v, 15), busy: racing, low: f.low })) {
              autoGroup = cue.group
              if (begin(f)) nextCut = clock + (director.pick === 'always' ? 5 : director.pick === 'often' ? 18 : 45)
              else stop(false)
            }
          }
          if (!deferred) lastCue = cue
          const was = director.shot
          const tick = director.tick({
            holdMoto,
            t: clock,
            covered: coveredFor(f.s, f.v, was && clock < was.t0 + was.dur ? Math.max(1, was.t0 + was.dur - clock) : 15),
            busy: racing,
            low: f.low,
            scene: () => {
              if (!ahead || clock - ahead.at > 1 || Math.abs(f.s - ahead.s) > 30) {
                ahead = { at: clock, s: f.s, val: sceneAhead({ track: d.track, s: f.s, hairpinS: hairpinS(), summitS, townS: d.townS(), bridges: d.stretches.filter((st) => st.kind === 'bridge'), waterAt: d.waterAt, heightAt: d.groundY }) }
              }
              return ahead.val
            },
          })
          // Racing hard or a tunnel: a straight cut back; held long enough: the short blend
          if (tick.ended) {
            autoGroup = undefined
            stop(!racing && !tick.started)
          }
          if (tick.started) begin(f)
        }
      }
      const shot = director.shot
      if (shot && plan) {
        const k = want ? want.k : Math.min(1, (clock - shot.t0) / shot.dur)
        const sub = subjectOf(f, plan.kind)
        const gapS = sub.gapS ?? sub.gapM / Math.max(4, f.v)
        gap = sub.focus === 'break' && gapS >= 0.5 ? gapCaption(gapS) : null
        if (f.racers) {
          // A group's midpoint may be empty or on a different elevation. Follow
          // an actual member of a selected break, otherwise follow our rider.
          let at = f.rider
          let s = f.s
          if (sub.focus === 'selected' || sub.focus === 'break') {
            const nearest = raceCameraRider(f.racers, sub.groupId, sub.s, sub.spread, trackedRacer)
            trackedRacer = nearest?.id
            if (nearest) {
              at = racerPose(d.track, nearest.distanceM, nearest.lane)
              s = nearest.distanceM
            }
          } else trackedRacer = undefined
          const cue = f.racers[0]?.cameraCue?.title
          if (plan.kind === 'moto' && (cue === 'lineApproach' || cue === 'sprint' || cue === 'summit')) {
            plan.followMoto = true
          }
          const moto = plan.kind === 'moto'
          if (moto && !REVIEW && (personal || cue === 'lineApproach')) plan.playerFocus = true
          const [tx, tz] = tangentAt(d.track, s, moto ? 9 : 24)
          yaw = trackingYaw(yaw, Math.atan2(tz, tx), f.dt, moto)
          // A split can change the measured group length in a single frame.
          // Ease the lens to its new framing without zooming out for stragglers.
          const span = Math.min(34, sub.spread)
          framedSpread = framedSpread === undefined || f.still ? span
            : framedSpread + (span - framedSpread) * damp(1.6, f.dt)
          const finish = f.racers[0]?.finishCameraM
          if (moto && finish !== undefined && !f.still && finish - f.s <= f.v * 4 && !plan.finishAnchor) {
            const point = trackAt(d.track, finish - 3)
            const [dx, dz] = tangentAt(d.track, finish - 3, 8)
            const x = point.x - dz * plan.side * 2.85
            const z = point.z + dx * plan.side * 2.85
            plan.finishAnchor = { x, y: Math.max(point.y, d.groundY(x, z)) + 1.5, z }
          }
          // A held rider or finish view never consumes the operator's
          // pan, lean or lag. Skip two road samples and a field scan.
          if (plan.motion && !plan.playerFocus && !plan.finishAnchor && !plan.followMoto && !f.still && !REVIEW) {
            const [ax, az] = tangentAt(d.track, s - 4)
            const [bx, bz] = tangentAt(d.track, s + 8)
            const turn = Math.atan2(ax * bz - az * bx, ax * bx + az * bz) / 12
            plan.motion.step(f.dt, f.s, f.v, turn, f.racers)
          }
          const pose = raceTrackingPose(plan, {
            spreadM: framedSpread,
            k, tSec: clock - shot.t0, subject: at, dir: [Math.cos(yaw), Math.sin(yaw)],
            grade: moto ? gradeAt(d.track, s) : 0, chaseSlope: f.chaseSlope,
            raceMetres: f.s, aspect: f.aspect, still: f.still,
          }, d.groundY)
          const { pos, look } = pose
          const target = plan.kind === 'moto' ? { x: at.x, y: at.y + 1, z: at.z } : look
          if (d.clearFraction(target.x, target.y + 0.55, target.z, pos.x, pos.y, pos.z) < 0.98 ||
              sightBlocked(d.groundY, pos, target, { marginM: 0.25, skipEndM: 1 })) {
            director.cancel(clock)
            stop(false)
            return null
          }
          last = pose
          setCam('tv-' + plan.kind)
          return pose
        }
        const raw = shotPose(plan, { k, tSec: want ? shot.dur * k : clock - shot.t0, subject: sub.at, dir: heading(sub.s, plan.kind), aspect: f.aspect, still: f.still && !want, spreadM: sub.spread })
        const safe = clearPose(plan.kind, raw, sub.at, d.groundY)
        // Off the built ground, or the terrain hides the rider from a ground camera: back to the rider
        const heli = plan.kind === 'heli-track' || plan.kind === 'heli-orbit'
        const drawn = heli ? d.shownAt(raw.pos.x, raw.pos.z) : d.liveHeight(raw.pos.x, raw.pos.z) !== null
        if (!safe || !drawn || Math.hypot(raw.pos.x - f.rider.x, raw.pos.z - f.rider.z) > REACH_M[plan.kind] + 400) {
          director.cancel(clock)
          stop(true)
        } else {
          // The climb for a clear view eases in and out; the minimum over the ground holds hard
          const hard = d.groundY(raw.pos.x, raw.pos.z) + (AERIAL.has(plan.kind) ? 30 : 0.5)
          const need = safe.pos.y - raw.pos.y
          liftY = liftFresh ? need : liftY + (need - liftY) * damp(need > liftY ? 3 : 0.8, f.dt)
          liftFresh = false
          const pos = { x: raw.pos.x, y: Math.max(hard, raw.pos.y + liftY), z: raw.pos.z }
          // A house or a crown between the camera and the rider for over a second: cut back (not
          // during the orbit's wide on the place: only its push in on the rider needs a clear view)
          sightAt -= f.dt
          if (plan.kind === 'heli-orbit' && k < 0.68) blocked = 0
          else if (sightAt <= 0) {
            sightAt = 0.25
            const hy = sub.at.y + 1.2
            blocked = d.clearFraction(sub.at.x, hy, sub.at.z, pos.x, pos.y, pos.z) < (heli ? HELI_CLEAR : 0.98) ? blocked + 0.25 : 0
          }
          if (blocked > 1 && !REVIEW) {
            director.cancel(clock)
            stop(true)
          } else {
            last = { ...safe, pos }
            setCam(`tv-${plan.kind}`)
            return last
          }
        }
      }
      // The short blend back to the rider camera (eased out: most of the way in the first half)
      if (blendFrom && blendK < 1) {
        blendK = Math.min(1, blendK + f.dt / BLEND_BACK_S)
        const e = easeOut(blendK)
        const out: Pose = {
          pos: lerpVec(blendFrom.pos, f.riderPos, e),
          look: lerpVec(blendFrom.look, f.riderLook, e),
          fov: lerp(blendFrom.fov, f.riderFov, e),
          near: blendK > 0.5 ? 0.3 : blendFrom.near,
        }
        // Mid-blend the camera can cross a ridge: never under the ground
        out.pos.y = Math.max(out.pos.y, d.groundY(out.pos.x, out.pos.z) + 1)
        if (blendK >= 1) blendFrom = null
        return out
      }
      return null
    },
  }
}

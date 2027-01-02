// Ghost riders in the 3D world (Indoor step 2, Camille's step2-ux.md §4): each ghost the ride
// races (IndoorSession.ghostPositions: a kind and a route distance) rides our road at its
// distance, in its own lane so it never sits inside our rider. No shadow, no collision: ghosts
// pass through the ambient riders. Pure (no three.js): placement, smoothing, the draw window
// and the off-screen edge marker are tested here; components/world3d/ghost-scene.ts draws.

import type { Jersey } from '../race/jerseys'
import type { GhostKind, GhostMarker, GroupLabel, RacerPosition as EngineRacerPosition } from '../../../packages/terrae-cycling'
import { riderSurfaceY, tangentAt, trackAt, visualPitchAt, type Track } from '@terrae/engine/routes'
import { laneSide, RIDER_LANE_M } from '@terrae/engine/environment'

export type { GhostKind, GhostPosition, GhostMarker } from '../../../packages/terrae-cycling'

export interface RacerAppearance {
  reaction?: { seconds: number; won: boolean; teamWin: boolean }
  worldKit?: import('../race/jerseys').ChampionKit
  glance?: number
  cadence?: number
  strain?: number
  jumping?: boolean
  teammate?: boolean
  teamJersey?: { primary: string; secondary: string }
  jersey?: Jersey
  secondary?: string
}
// The first position carries this field-wide signal during a road start.
export type RacerPosition = EngineRacerPosition & RacerAppearance & { onGrid?: boolean; laneSlope?: number }

/** Live simulated group data carried with a racer for the broadcast overlay and TV camera. */
export interface RaceGroupPosition {
  id: number
  label: GroupLabel
  gapToLeadS: number
  /** Negative when the group is ahead of the player. */
  gapToPlayerS: number
  isPlayer: boolean
}

/** Application-only racer metadata; the vendored engine contract stays unchanged. */
export interface RaceRacerPosition extends RacerPosition {
  playerMoment?: boolean
  finishCameraM?: number
  raceGroup?: RaceGroupPosition
  cameraCue?: { title: string; group?: number; duel?: [number, number] }
  focusGroupId?: number | null
}

/**
 * Lateral offsets from the centre line (positive = right of travel, as in ambient.ts). We ride
 * at RIDER_LANE_M (1.3); same-way riders at 2.35, oncoming at -1.7. The ghosts ride inside us,
 * a metre apart from us and from each other, so at the same distance they ride side by side
 */
export const GHOST_LANE_M: Record<GhostKind, number> = { previous: 0.3, estimated: -0.7 }
/** A bike is about 0.6 m wide: lane centres this far apart never overlap */
export const GHOST_CLEAR_M = 0.9
/** Ghosts are drawn within this window of us, metres; beyond it only their edge marker shows */
export const GHOST_DRAW_M = { behind: 250, ahead: 1500 }
/** A jump bigger than this (a seek, a resume, a ghost switched) snaps instead of easing */
export const GHOST_SNAP_M = 40

export interface GhostPose {
  kind: GhostKind
  /** Route distance, metres (clamped to the track) */
  s: number
  x: number
  y: number
  z: number
  /** Heading about +y (radians) and pitch with the road, like our rider */
  yaw: number
  pitch: number
}

/** Where a ghost at route distance `distanceM` rides: our road at that distance, in its lane */
export function ghostPose(track: Track, kind: GhostKind, distanceM: number): GhostPose {
  const s = Math.max(0, Math.min(track.total, distanceM))
  const p = trackAt(track, s)
  const [tx, tz] = tangentAt(track, s, 4)
  const lane = GHOST_LANE_M[kind] * laneSide()
  const pitch = visualPitchAt(track, s)
  // Same frame as world-scene placeRider: right of travel is (-tz, tx)
  return { kind, s, x: p.x - tz * lane, y: riderSurfaceY(track, s, pitch), z: p.z + tx * lane, yaw: Math.atan2(-tz, tx), pitch }
}

/**
 * The distance shown for a ghost: the session's position eases in (it moves in 1 s steps
 * between recorder ticks), and a big jump snaps
 */
export function easeGhost(shown: number | null, target: number, dt: number): number {
  if (shown === null || !Number.isFinite(shown) || Math.abs(target - shown) > GHOST_SNAP_M) return target
  return shown + (target - shown) * Math.min(1, dt * 6)
}

/** Is a ghost at `s` drawn while we are at `usS`? */
export function ghostInWindow(s: number, usS: number): boolean {
  const d = s - usS
  return d >= -GHOST_DRAW_M.behind && d <= GHOST_DRAW_M.ahead
}

/** Every ghost lane is clear of ours and of the other ghost (used by the test, and a guard) */
export function lanesClear(): boolean {
  const lanes = Object.values(GHOST_LANE_M)
  if (lanes.some((l) => Math.abs(l - RIDER_LANE_M) < GHOST_CLEAR_M)) return false
  for (let i = 0; i < lanes.length; i++) for (let j = i + 1; j < lanes.length; j++) if (Math.abs(lanes[i] - lanes[j]) < GHOST_CLEAR_M) return false
  return true
}

/** Racers are drawn within this window of us, metres (the peloton stays readable, phones stay fast) */
export const RACER_DRAW_M = { behind: 120, ahead: 400 }

/** Continuation in the drawn road's coordinates. The timed track ends at the line. */
export interface FinishRoad { track: Track; lineM: number }

/** Where a racer rides: our road at its distance, in its lane (the frame of ghostPose) */
export function racerPose(
  track: Track,
  distanceM: number,
  laneM: number,
  contact?: (x: number, z: number, tx: number, tz: number, y: number, pitch: number) => { y: number; pitch: number } | undefined,
  finishRoad?: FinishRoad,
  // Lateral metres per metre of forward travel, in lane coordinates.
  laneSlope = 0,
): Omit<GhostPose, 'kind'> {
  if (finishRoad && distanceM > track.total) {
    distanceM = finishRoad.lineM + (distanceM - track.total)
    track = finishRoad.track
  }
  const side = laneSide()
  const lane = laneM * side
  const s = Math.max(0, Math.min(track.total, distanceM))
  const p = trackAt(track, s)
  const [tx, tz] = tangentAt(track, s, 4)
  const pitch = visualPitchAt(track, s)
  const x = p.x - tz * lane, z = p.z + tx * lane
  // Use the same tyre chord as the player on crowns and cambered
  // bends. A missing triangle or the wrong deck keeps the track pose.
  // The bike turns about its own centre. Rotate both tyre probes with
  // the bars, keeping the lane offset perpendicular to the road itself.
  let dx = tx, dz = tz
  if (laneSlope) {
    const slope = laneSlope * side
    const scale = 1 / Math.sqrt(1 + slope * slope)
    dx = (tx - slope * tz) * scale
    dz = (tz + slope * tx) * scale
  }
  const tyres = contact?.(x, z, dx, dz, p.y, pitch)
  const yaw = Math.atan2(-dz, dx)
  if (tyres && Math.abs(tyres.y - p.y) < 0.24) return { s, x, y: tyres.y, z, yaw, pitch: tyres.pitch }
  return { s, x, y: riderSurfaceY(track, s, pitch), z, yaw, pitch }
}

/** Margins of the marker band: the HUD keeps the top and bottom of the view */
export const MARKER_BAND = { side: 72, top: 0.3, bottom: 0.68 }

/**
 * The edge marker for a ghost from its clip-space position (x, y, w after the projection;
 * w <= 0 means behind the camera). On screen when it projects inside the view; otherwise the
 * marker sits on the left or right edge on the ghost's side, its height clamped to the
 * middle band, so it never covers the HUD panels or the controls bar
 */
export function ghostMarker(kind: GhostKind, deltaM: number, clip: { x: number; y: number; w: number }, width: number, height: number): GhostMarker {
  const behind = clip.w <= 1e-6
  const nx = behind ? -clip.x / Math.max(1e-6, Math.abs(clip.w)) : clip.x / clip.w
  const ny = behind ? -clip.y / Math.max(1e-6, Math.abs(clip.w)) : clip.y / clip.w
  const onScreen = !behind && Math.abs(nx) <= 1 && Math.abs(ny) <= 1
  const px = ((nx + 1) / 2) * width
  const py = ((1 - ny) / 2) * height
  // Off screen: to the side it lies on (a ghost straight behind goes to the left edge)
  const right = behind ? nx > 0.05 : nx > 0 && (Math.abs(nx) > 1 || px > width / 2)
  const half = MARKER_BAND.side
  const x = onScreen ? px : right ? width - half : half
  const y = onScreen ? py : Math.max(height * MARKER_BAND.top, Math.min(height * MARKER_BAND.bottom, behind ? height * MARKER_BAND.bottom : py))
  return { kind, deltaM, onScreen, x, y }
}

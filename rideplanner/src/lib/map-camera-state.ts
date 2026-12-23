// The rider's map camera around a flight, and the relief factor. Pure: no MapLibre import, no
// store (vitest: map-camera-state.test.ts). MapView reads the map into a CameraState when a
// flight starts and puts it back when the flight ends or is stopped.
//
// Relief honesty ruling (council 2026-10-01-20): true relief (1x) is the default, in 3D and in
// the flight. 1.5x and 2x are the rider's choice, always labelled on the map. The flight never
// changes the rider's factor, and its pitch is fixed (never driven by the gradient).

/** Terrain exaggeration factors a rider can pick. 1 = true relief */
export const RELIEF_FACTORS = [1, 1.5, 2] as const
export type ReliefFactor = (typeof RELIEF_FACTORS)[number]

/** Default: true relief */
export const DEFAULT_RELIEF: ReliefFactor = 1

/**
 * Device key of the factor. A new key on purpose: before R36 the factor was a hard-coded 1.5
 * (never stored, never picked by the rider), so every existing rider starts at 1x and nothing
 * is migrated. A stored value is always an explicit pick
 */
export const RELIEF_KEY = 'rideplanner:relief:v1'

/** Pitch of the 3D view when the rider turns 3D on */
export const PITCH_3D = 60

/** The flight's one pitch: constant, so a climb never reads steeper than it is */
export const FLIGHT_PITCH = 60

/** A stored value read back: one of RELIEF_FACTORS, else the default */
export function parseRelief(raw: string | null | undefined): ReliefFactor {
  const n = Number(raw)
  return (RELIEF_FACTORS as readonly number[]).includes(n) ? (n as ReliefFactor) : DEFAULT_RELIEF
}

/** Whether the map shows exaggerated relief (the on-map chip says so whenever this is true) */
export function isExaggerated(factor: number): boolean {
  return factor !== 1
}

/**
 * The terrain exaggeration the map should have: the rider's factor while 3D is on or a flight
 * runs (the flight drapes the map over the terrain even with 3D off), else none
 */
export function terrainExaggeration(is3D: boolean, flying: boolean, factor: ReliefFactor): number | null {
  return is3D || flying ? factor : null
}

/** What the map looked like before a flight */
export interface CameraState {
  center: [number, number]
  zoom: number
  pitch: number
  bearing: number
  /** 3D terrain was on */
  is3D: boolean
  /** Terrain exaggeration on the map (null: no terrain) */
  exaggeration: number | null
  /** Height of the centre (m, at that exaggeration): MapLibre needs it to land the camera exactly */
  elevation: number
}

/** The read side of a MapLibre map that a CameraState needs */
export interface CameraReader {
  getCenter(): { lng: number; lat: number }
  getZoom(): number
  getPitch(): number
  getBearing(): number
  getTerrain(): { exaggeration?: number } | null | undefined
  getCenterElevation(): number
}

/** The rider's camera before a flight */
export function captureCamera(map: CameraReader, is3D: boolean): CameraState {
  const c = map.getCenter()
  const terrain = map.getTerrain()
  return {
    center: [c.lng, c.lat],
    zoom: map.getZoom(),
    pitch: map.getPitch(),
    bearing: map.getBearing(),
    is3D,
    exaggeration: terrain ? (terrain.exaggeration ?? 1) : null,
    elevation: map.getCenterElevation(),
  }
}

/** Where the camera eases to after a flight, and the terrain it gets back */
export interface CameraRestore {
  center: [number, number]
  zoom: number
  pitch: number
  bearing: number
  /** Terrain exaggeration to set (null: terrain off) */
  exaggeration: number | null
  /**
   * Centre height to land on: the saved one while the terrain is the same as before the flight,
   * 0 without terrain, undefined when the factor changed meanwhile (the map finds it)
   */
  elevation: number | undefined
}

/**
 * The camera after a flight: the rider's exact view from before it (centre, zoom, pitch,
 * bearing). The terrain follows the rider's settings now (3D on/off and factor live in the
 * store, and the flight never changes them). If the rider switched 3D during the flight, the
 * saved pitch belonged to the other mode: 3D on gets PITCH_3D, 3D off gets a flat map
 */
export function restoreCamera(saved: CameraState, is3D: boolean, factor: ReliefFactor): CameraRestore {
  const pitch = saved.is3D === is3D ? saved.pitch : is3D ? PITCH_3D : 0
  const exaggeration = terrainExaggeration(is3D, false, factor)
  return {
    center: saved.center,
    zoom: saved.zoom,
    pitch,
    bearing: saved.bearing,
    exaggeration,
    elevation: exaggeration === null ? 0 : exaggeration === saved.exaggeration ? saved.elevation : undefined,
  }
}

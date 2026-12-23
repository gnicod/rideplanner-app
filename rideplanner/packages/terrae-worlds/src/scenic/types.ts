import type * as THREE from 'three'
import type { RoutePoint } from '@terrae/engine/simulation'
import type { LocalProjection } from '@terrae/engine/simulation'
import type { Track } from '@terrae/engine/simulation'
import type { Season } from '@terrae/engine/simulation'
import type { WorldTheme } from '@terrae/engine/simulation'
import type { Light } from '@terrae/engine/scene-kit'
import type { MapLines } from '@terrae/engine/scene-kit'

export interface ScenicTown {
  atM: number
  name: string
}

export interface ScenicMarinaPontoon {
  x0: number
  z0: number
  x1: number
  z1: number
  slips: number
}

export interface ScenicMarina {
  id: string
  centerX: number
  centerZ: number
  basinRadius: number
  entranceAngle: number
  breakwaterPts: Array<[number, number]>
  pontoons: ScenicMarinaPontoon[]
  beaconX: number
  beaconZ: number
}

export interface ScenicVillage {
  id: string
  name: string
  centerX: number
  centerZ: number
  radius: number
  churchAt?: [number, number]
  lighthouseAt?: [number, number]
  waterfrontArc?: { x0: number; z0: number; x1: number; z1: number }
}

export interface RoadQuery {
  s: number
  dist: number
  roadY: number
  /** Signed lateral distance from road centreline (+ = seaward / right of travel, - = landward / uphill) */
  signedSide: number
}

export interface ScenicWorldData {
  id: string
  originLng: number
  originLat: number
  proj: LocalProjection
  track: Track
  points: RoutePoint[]
  towns: ScenicTown[]
  marinas: ScenicMarina[]
  villages: ScenicVillage[]
  minimapLines: MapLines
  /** Shortest distance query from (x, z) onto the scenic coastal road */
  nearestRoad(x: number, z: number): RoadQuery
  /** Analytical terrain surface elevation (above sea level 0 m; negative underwater) */
  groundHeight(x: number, z: number): number
  /** Exact water column depth in metres (0 on dry land) */
  waterDepth(x: number, z: number): number
  /** Distance to nearest road centreline in metres */
  nearestRoadDist(x: number, z: number): number
  /** Signed coastline offset: positive seaward over water, negative inland */
  shoreDist(x: number, z: number): number
  /** Coastline z(x) coordinate for open sea framing */
  coastZ(x: number): number
}

export interface ScenicSceneStats {
  trees: number
  houses: number
  boats: number
}

export interface ScenicSceneHandle {
  group: THREE.Group
  update(dt: number, elapsed: number, camPos: THREE.Vector3, sunDir: THREE.Vector3): void
  setLight(light: Light, sunDir: THREE.Vector3, theme: WorldTheme): void
  setSeason(season: Season): void
  stats(): ScenicSceneStats
  dispose(): void
}

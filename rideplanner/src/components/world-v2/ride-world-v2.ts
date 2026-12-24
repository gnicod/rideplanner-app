// The ride app's World v2 entry (E8d): the engine's world (create-world-v2.ts buildWorldV2) with the ride's game plugins in.
// The race rig (ghosts, peloton, race props, climb signs, TV cameras) and the bake requests through the app's API client are
// the ride's, not the engine's: they come in here, so the engine's own graph reaches no app file.
import type { RoutePoint } from '@terrae/engine/core'
import { apiClient } from '../../services/api-client'
import type { WorldHandle } from '../world3d/world-scene'
import { buildWorldV2, type WorldV2Options } from '../../../packages/terrae-cycling/renderer'
import { roadsideWall } from '../../../packages/terrae-worlds/walls'
import { createRaceRig } from './race-rig'
import { readW3dQuery, rideDevHooks, rideHideSource } from './ride-debug'

/**
 * The ride's options over the engine's, unless the caller set its own: the race rig and the bake client, and (E8e) the page's
 * `?w3d…` switches, its dev globals (window.__worldV2Dev, __worldV2Fly) and the stored hide list
 */
type RideWorldOptions = WorldV2Options & { tvAlways?: () => boolean }

export function rideWorldOptions({ tvAlways, ...opts }: RideWorldOptions): WorldV2Options {
  return { wallModel: roadsideWall, raceRig: (deps, track) => createRaceRig(deps, track, tvAlways, opts.riderKit), bake: apiClient, debug: readW3dQuery(), devHooks: rideDevHooks(), hide: rideHideSource(), ...opts }
}

/** v2 takes no RouteWorld: the world is built from the road network around the rider, not from prepareRoute */
export function createWorldV2(stage: HTMLElement, points: readonly RoutePoint[], opts: RideWorldOptions): WorldHandle {
  return buildWorldV2(stage, points, rideWorldOptions(opts)).handle
}

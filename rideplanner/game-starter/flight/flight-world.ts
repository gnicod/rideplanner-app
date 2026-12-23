import { createEngine, type DataEndpoints, type WorldLoading, type WorldV2Options } from '@terrae/engine'
import type { WorldHandle } from '@terrae/engine/contracts'
import { browserTileFetcher, measureLine } from '@terrae/engine/dem'
import { checkSeed, seedLine, seedPoints, seedHeadingRad, SEED_DEM_TIMEOUT_MS, SEED_DEM_ZOOM, type WorldSeed } from './seed'
import type { FlightRig } from './flight-rig'
import { createFreeFlight, type FreeFlight } from './free-flight-adapter'
import type { ControllerFactory } from '@terrae/engine'

export function flightController(altitudeM: number): ControllerFactory {
  return context => ({
    ...createFreeFlight({
      ...context, altitudeM, panel: true, takeOff: context.start,
      diagnostics(api) {
        if (typeof window === 'undefined') return
        if (api) Object.assign(window, { __worldV2Fly: api })
        else Reflect.deleteProperty(window, '__worldV2Fly')
      },
    }),
    prefetchR1: context.predict ? 10 : undefined,
  })
}

/** What createFlightWorld takes beyond the seed and the endpoints (the world's own options, the route ones left out) */
export interface FlightWorldOptions extends Partial<Omit<WorldV2Options, 'endpoints' | 'controller' | 'drawRoute' | 'startM' | 'surface' | 'tv' | 'raceRig' | 'bake'>> {
  /** The fly dev panel over the canvas (climb / sink buttons, the data-fly line); off by default: a game draws its own HUD */
  panel?: boolean
  /** Aborts the seed's DEM read (the world is not built then: the promise rejects with an AbortError) */
  signal?: AbortSignal
  /** E8c: the game's own plane and camera (lib/world-engine/flight-rig.ts); absent = the built-in free flight */
  rig?: FlightRig
}

/** A world flown from a seed (E8b): the world's handle, the plane, and whether the seed's heights came from the DEM */
export interface FlightWorld {
  readonly world: WorldHandle
  readonly flight: FreeFlight
  /** The seed track's heights came from the DEM (false: it is flat at 0 m and the plane finds the ground as it streams in) */
  readonly seedDem: boolean
  /** The seed track the world was built on (lat, lng, distance, elevation) */
  readonly seedTrack: ReadonlyArray<{ lat: number; lng: number; distance: number; elevation: number }>
  /** What the world is loading now (near cells, data tiles, the far view), for loading bars */
  loading(): WorldLoading
  /** GL1: keep the stream's load budget (ms a frame) after the first band stood, 0 to let go: the game's load hold */
  holdLoad(ms: number): void
  dispose(): void
}

/**
 * The first engine-only entry (E8b): a world with no route, a plane over `seed` at `seed.altitude` m over the ground,
 * heading `seed.heading` degrees. Reads the seed's heights from the DEM (one z10 Terrarium tile or two, the far rings'
 * own), then builds the world on a 2 km seed track (seed.ts) with the flight on and no route drawn. The plane takes off
 * once its first band stands (the E7a ReadyRule: `data-ready="1"` and opts.onReady), like ?w3dfly in the ride app.
 */
export async function createFlightWorld(stage: HTMLElement, seed: WorldSeed, endpoints: DataEndpoints, opts: FlightWorldOptions = {}): Promise<FlightWorld> {
  checkSeed(seed)
  const { panel, signal, rig, ...world } = opts
  const line = seedLine(seed)
  const dem = await measureLine(line, browserTileFetcher(endpoints.terrarium), { z: SEED_DEM_ZOOM, timeoutMs: SEED_DEM_TIMEOUT_MS, signal }).catch(() => null)
  if (signal?.aborted) throw Object.assign(new Error('createFlightWorld aborted'), { name: 'AbortError' })
  const seedDem = !!dem?.ok
  const track = seedPoints(seed, dem?.ok ? dem.elevations : null)
  const capture: { flight?: FreeFlight } = {}
  const built = await createEngine(stage, {
    mode: 'custom',
    points: track,
    options: {
      onHud: () => {},
      paused: true,
      ...world,
      endpoints,
      controller: context => {
        const flight = createFreeFlight({
          ...context, altitudeM: seed.altitude, panel: panel ?? false, rig,
          takeOff: seedTakeOff(context.origin, seedHeadingRad(seed)), liftAtReady: true,
        })
        capture.flight = flight
        return { ...flight, prefetchR1: context.predict ? 10 : undefined }
      },
      drawRoute: false,
      startM: 0,
    },
  })
  const flight = capture.flight
  if (!flight) throw new Error('createFlightWorld: no flight built')
  return { world: built.handle, flight, seedDem, seedTrack: track, loading: built.loading, holdLoad: built.holdLoad, dispose: () => built.handle.dispose() }
}

/** E8b: the take-off over the seed track's first point: its planner height, the seed's heading (else the first leg's bearing) */
function seedTakeOff(poly: { px: Float64Array; pz: Float64Array; elevAt(s: number): number }, heading?: number): { pos: { x: number; y: number; z: number }; heading: number } {
  const n = poly.px.length
  const h = Number.isFinite(heading) ? (heading as number) : n >= 2 ? Math.atan2(poly.px[1] - poly.px[0], -(poly.pz[1] - poly.pz[0])) : 0
  // Never under the sea: off a coast the seed line's DEM reads the sea floor, hundreds of metres down (E8d)
  const y = poly.elevAt(0)
  return { pos: { x: n ? poly.px[0] : 0, y: Number.isFinite(y) ? Math.max(0, y) : y, z: n ? poly.pz[0] : 0 }, heading: h }
}

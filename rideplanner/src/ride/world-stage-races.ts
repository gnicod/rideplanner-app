import { OPEN_WORLDS } from '../../packages/terrae-worlds'
import { riderFrom, stretchSeconds } from '../lib/ride-time'
import type { ElevationPoint } from '../types'
import { tourCourse, type TourCourse } from './scenic-tours'

export const STAGE_RACE_DURATIONS = [20, 30, 45] as const
export type StageRaceDuration = (typeof STAGE_RACE_DURATIONS)[number]

export interface WorldStageRace {
  id: string
  name: string
  targetMinutes: StageRaceDuration
  worlds: readonly string[]
  stages: TourCourse[]
}

/** Estimated riding duration in minutes for a stage profile (race effort by default) */
export function stageMinutes(
  points: readonly ElevationPoint[],
  rider = riderFrom(null, { effort: 'race' }),
): number {
  if (points.length < 2) return 0
  return stretchSeconds(points, 0, points.length - 1, rider) / 60
}

function shortWorldName(worldId: string): string {
  return OPEN_WORLDS[worldId].title.split(' · ')[0]
}

function resolveStage(routeId: string, format: 'road' | 'itt'): TourCourse {
  const base = tourCourse(routeId)
  if (!base?.world) throw new Error(`Missing open-world route for stage race: ${routeId}`)
  const place = shortWorldName(base.world.id)
  const name = base.name.startsWith(place) ? base.name : `${place} · ${base.name}`
  // Forward lazy km/ascentM getters without spreading base, which would compile every world eagerly on import.
  return {
    id: base.id,
    name,
    style: base.style,
    landscape: base.landscape,
    lat: base.lat,
    lng: base.lng,
    heights: base.heights,
    district: base.district,
    format,
    world: base.world,
    get km() { return base.km },
    get ascentM() { return base.ascentM },
  }
}

function buildRace(
  id: string,
  name: string,
  targetMinutes: StageRaceDuration,
  spec: ReadonlyArray<readonly [string, 'road' | 'itt']>,
): WorldStageRace {
  const stages = spec.map(([routeId, format]) => resolveStage(routeId, format))
  const worlds = stages.map((s) => shortWorldName(s.world!.id))
  return { id, name, targetMinutes, worlds, stages }
}

/** Curated 5-day global stage races across open worlds, grouped into ~20, ~30, and ~45 min stage tiers */
export const WORLD_STAGE_RACES: readonly WorldStageRace[] = [
  // ~20 min per stage
  buildRace('global-sprint-coasts', 'World Express · Coasts & Glaciers', 20, [
    ['world-patagonia-shore', 'road'],
    ['world-newzealand-shore', 'road'],
    ['world-catalunya-far', 'itt'],
    ['world-bali-shore', 'road'],
    ['world-alps-highroad', 'road'],
  ]),
  buildRace('global-sprint-canyons', 'World Express · Canyons & Peaks', 20, [
    ['world-atlantic-pass', 'road'],
    ['world-utah-pass', 'road'],
    ['world-iceland-pass', 'itt'],
    ['world-cappadocia-pass', 'road'],
    ['world-dolomites-highroad', 'road'],
  ]),
  buildRace('global-sprint-bridges', 'World Express · Bridges & Volcanoes', 20, [
    ['world-peru-shore', 'road'],
    ['world-dales-pass', 'itt'],
    ['world-jura-pass', 'road'],
    ['world-canaries-pass', 'road'],
    ['world-rockies-highroad', 'road'],
  ]),

  // ~30 min per stage
  buildRace('global-tour-oceans', 'World Tour · Oceans & Horizons', 30, [
    ['world-cape-discovery', 'road'],
    ['world-rio-discovery', 'road'],
    ['world-greece-signature', 'itt'],
    ['world-outback-signature', 'road'],
    ['world-japan-west', 'road'],
  ]),
  buildRace('global-tour-lanterns', 'World Tour · Lanterns & Fjords', 30, [
    ['world-egypt-discovery', 'road'],
    ['world-china-shore', 'road'],
    ['world-norway-signature', 'itt'],
    ['world-newzealand-discovery', 'road'],
    ['world-peru-highroad', 'road'],
  ]),
  buildRace('global-tour-highlands', 'World Tour · Highlands & Temples', 30, [
    ['world-sweden-discovery', 'road'],
    ['world-vietnam-discovery', 'road'],
    ['world-asturias-pass', 'itt'],
    ['world-utah-hidden', 'road'],
    ['world-nepal-highroad', 'road'],
  ]),

  // ~45 min per stage
  buildRace('global-classic-continents', 'World Classic · Five Continents', 45, [
    ['world-mexico-signature', 'road'],
    ['world-tuscany-signature', 'road'],
    ['world-egypt-pass', 'itt'],
    ['world-newzealand-signature', 'road'],
    ['world-japan-ridge', 'road'],
  ]),
  buildRace('global-classic-horizons', 'World Classic · Red Rock to Dolomites', 45, [
    ['world-china-east', 'road'],
    ['world-utah-valley', 'road'],
    ['world-sweden-pass', 'itt'],
    ['world-canaries-east', 'road'],
    ['world-dolomites-east', 'road'],
  ]),
  buildRace('global-classic-glaciers', 'World Classic · Ice & Clouds', 45, [
    ['world-iceland-signature', 'road'],
    ['world-rockies-west', 'road'],
    ['world-lapland-signature', 'itt'],
    ['world-peru-signature', 'road'],
    ['world-canaries-west', 'road'],
  ]),
]

export function worldStageRace(id: string | undefined): WorldStageRace | undefined {
  return id ? WORLD_STAGE_RACES.find((r) => r.id === id) : undefined
}

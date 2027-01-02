import { proCourse } from './pro-courses'
import type { StageRaceDuration } from './world-stage-races'
import type { Rider } from '../lib/ride-time'
import { regionalCourse, regionalStages } from './regional-stages'
import { grandCourse } from './grand-tours'
import type { StageStyle, ScenicStyle } from '../../packages/terrae-worlds/scenery'
import { riderFrom, stretchSeconds } from '../lib/ride-time'
import { scenicRoute, type ScenicCourse } from './scenic-routes'
import { OPEN_WORLDS, compiledWorld, highRoads, signature, routePoints } from '../../packages/terrae-worlds'

const RACE_RIDER = riderFrom(null, { effort: 'race' })

export interface TourCourse extends ScenicCourse {
  style: ScenicStyle
  format: 'road' | 'itt'
  heights: number[]
  district?: boolean
  ascentM?: number
  climbGrade?: number
  peakGrade?: number
  /** A route through an open world: its roads, its places, shared with the other stages of that world */
  world?: { id: string; route: string; free?: boolean; raceRoad?: boolean }
}

// Heights in metres at each kilometre. Each stage has its own curvature
// and elevation schedule, shared by the preview, race and trainer.
function day(id: StageStyle, name: string, landscape: TourCourse['landscape'], lat: number, lng: number,
  heights: number[], bend: number, format: TourCourse['format'] = 'road'): TourCourse {
  return { style: id, id: 'tour-' + id, name, landscape, lat, lng, km: heights.length - 1, heights, bend, format }
}

export const TOURS = [
  { id: 'jura', name: 'Tour du Jura', stages: [
    day('chalain', 'Lac de Chalain', 'jura', 46.66, 5.77, [514,522,509,515,505,510], 1.31, 'itt'),
    day('herisson', 'Cascades du Hérisson', 'jura', 46.62, 5.86, [510,522,561,598,565,545,571,618,656,691,703], 0.94),
    day('clairvaux', 'Lacs de Clairvaux', 'jura', 46.57, 5.75, [553,586,554,536,562,575,532,510,541,564,529,515,511], 1.09),
    day('sapins', 'Route des Sapins', 'jura', 46.79, 5.97, [725,761,804,846,812,758,711,743,784,830], 0.89),
    day('faucille', 'Col de la Faucille', 'jura', 46.37, 6.01, [777,793,829,883,938,961,950,999,1053,1109,1165,1221,1278,1320], 0.83),
  ] },
  { id: 'catalonia', name: 'Volta Catalonia', stages: [
    day('maresme', 'Costa del Maresme', 'coast', 41.53, 2.45, [18,25,16,30,18,24,14,23,19,15,12], 1.37),
    day('tossa', 'Tossa de Mar', 'coast', 41.72, 2.92, [19,57,90,52,21,59,101,63,38,19,52,21], 0.88),
    day('montseny', 'Montseny', 'massif', 41.76, 2.4, [514,548,591,644,691,733,715,692,743,798,850,899,950], 1.12),
    day('garraf', 'Costes del Garraf', 'coast', 41.25, 1.82, [20,49,32,55,43,17,14], 1.04, 'itt'),
    day('montserrat', 'Santuari de Montserrat', 'massif', 41.59, 1.78, [235,261,283,338,376,352,371,419,469,521,578,632,687,718,721], 0.95),
  ] },
  // One ride per biome of the concept frames, about 30 minutes each for a club rider
  { id: 'biomes', name: 'Biome Rides', stages: [
    day('gardena', 'Dolomiti · Passo Gardena', 'jura', 46.55, 11.76, [1760,1792,1830,1871,1905,1938,1975,2010,2068,2121], 0.92),
    day('galibier', 'Hautes-Alpes · Col du Lautaret', 'jura', 45.04, 6.4, [1700,1728,1762,1790,1826,1851,1880,1914,1950,1990,2058], 1.03),
    day('uluru', 'Red Centre · Uluru Loop', 'outback', -25.34, 131.03, [495,498,502,499,496,503,507,504,500,497,501,505,502,498,500,503,499], 1.18, 'itt'),
    day('baume', 'Jura · Cirque de Baume', 'jura', 46.71, 5.65, [460,452,447,455,468,482,497,486,474,489,505,521,534,548,556], 0.97),
    day('cingles', 'Catalunya · Cingles de Bertí', 'massif', 41.72, 2.25, [560,575,594,612,603,590,612,640,668,690,676,665,688,712,735], 1.06),
  ] },
]

/** Every route of an open world as a stage: the same map, different roads */
function worldTour(id: string, style: StageStyle) {
  const def = OPEN_WORLDS[id]
  const measured = new Map<string, { km: number; ascentM: number; grade: number; peak: number }>()
  function stats(route: string) {
    const cached = measured.get(route)
    if (cached) return cached
    const points = routePoints(compiledWorld(id), route)
    let gain = 0, peak = 0
    for (let i = 1; i < points.length; i++) {
      const rise = points[i].elevation - points[i-1].elevation
      gain += Math.max(0, rise)
      peak = Math.max(peak, 100 * rise / (points[i].distance - points[i-1].distance))
    }
    const end = points[points.length - 1]
    const grade = 100 * (end.elevation - points[0].elevation) / end.distance
    const result = { km: end.distance / 1000, ascentM: Math.round(gain), grade, peak }
    measured.set(route, result)
    return result
  }
  const featured = signature(id)!
  const signatureRide: TourCourse = {
    style,
    id: `world-${id}-signature`,
    name: featured.name,
    landscape: 'massif',
    lat: def.lat,
    lng: def.lng,
    get km() {
      return stats('signature').km
    },
    get ascentM() {
      return stats('signature').ascentM
    },
    heights: [],
    format: 'road',
    world: { id, route: 'signature' },
  }
  const high = highRoads[id]
  const highRoad: TourCourse | undefined = high && {
    style, landscape: 'massif', lat: def.lat, lng: def.lng, heights: [], format: 'road',
    id: `world-${id}-highroad`, name: high.name,
    world: { id, route: 'highroad' },
    get km() { return stats('highroad').km },
    get ascentM() { return stats('highroad').ascentM },
  }
  return {
    highRoad,
    signatureRide,
    id: 'world-' + id,
    name: def.name,
    world: id,
    stages: def.routes.map((r): TourCourse => ({
      style,
      id: `world-${id}-${r.id}`,
      name: r.name,
      landscape: 'massif',
      lat: def.lat,
      lng: def.lng,
      district: r.district,
      get km() { return stats(r.id).km },
      get ascentM() { return stats(r.id).ascentM },
      get climbGrade() {
        return r.legs.length === 1 && def.roads.find(road => road.id === r.legs[0].road)?.elevationsM
          ? stats(r.id).grade : undefined
      },
      get peakGrade() { return this.climbGrade === undefined ? undefined : stats(r.id).peak },
      heights: [],
      format: r.format ?? 'road',
      world: { id, route: r.id },
    })),
  }
}

/** Open worlds: one map per biome, its stages ride different roads through it */
export const WORLD_TOURS = [
  worldTour('catalunya', 'cingles'), worldTour('jura', 'chalain'), worldTour('alps', 'galibier'),
  worldTour('dales', 'baume'), worldTour('outback', 'uluru'), worldTour('canaries', 'garraf'), worldTour('provence', 'montseny'),
  worldTour('japan', 'chalain'), worldTour('dolomites', 'gardena'), worldTour('atlantic', 'maresme'),
  worldTour('pyrenees', 'galibier'), worldTour('cappadocia', 'uluru'),
  worldTour('norway', 'galibier'), worldTour('iceland', 'garraf'), worldTour('tuscany', 'montseny'),
  worldTour('rockies', 'chalain'), worldTour('utah', 'uluru'),
  worldTour('asturias', 'galibier'), worldTour('china', 'gardena'), worldTour('mexico', 'montseny'),
  worldTour('peru', 'galibier'), worldTour('bali', 'garraf'),
  worldTour('patagonia', 'gardena'), worldTour('newzealand', 'chalain'),
  worldTour('lapland', 'chalain'), worldTour('jordan', 'uluru'), worldTour('egypt', 'uluru'),
  worldTour('sweden', 'maresme'), worldTour('scotland', 'baume'),
  worldTour('vietnam', 'montseny'), worldTour('nepal', 'galibier'), worldTour('greece', 'garraf'),
  worldTour('cape', 'maresme'), worldTour('rio', 'cingles'),
  worldTour('ardennaise', 'baume'), worldTour('flandrienne', 'chalain'),
  worldTour('ardennes', 'clairvaux'),
]

export const WORLD_RIDES = WORLD_TOURS.map((tour): TourCourse => {
  const stage = tour.stages[0]
  return {
    id: tour.id + '-free', name: OPEN_WORLDS[tour.world].title + ' · Free ride',
    style: stage.style, lat: stage.lat, lng: stage.lng, format: 'road', landscape: stage.landscape,
    world: { id: tour.world, route: stage.world!.route, free: true },
    km: 0, heights: [],
  }
})

export function tourCourse(id: string | null) {
  if (id?.startsWith('tour-') && id.includes('-2027-')) return grandCourse(id)
  if (id?.startsWith('world-') && id.includes('-cup-')) return proCourse(WORLD_TOURS, id)
  if (id?.includes('-path.')) {
    const region = WORLD_TOURS.find(tour => id.startsWith(tour.id + '-day'))
    return region && regionalCourse(region, id)
  }
  return WORLD_RIDES.find(stage => stage.id === id)
    ?? WORLD_TOURS.find(tour => tour.signatureRide.id === id)?.signatureRide
    ?? WORLD_TOURS.find(tour => tour.highRoad?.id === id)?.highRoad
    ?? [...TOURS, ...WORLD_TOURS].flatMap((tour): TourCourse[] => tour.stages).find(stage => stage.id === id)
}

export function previewStage(stage: ScenicCourse, rider = RACE_RIDER) {
  const { elevationData, totalDistance } = scenicRoute(stage)
  let gain = 0
  for (let i = 1; i < elevationData.length; i++) gain += Math.max(0, elevationData[i].elevation - elevationData[i-1].elevation)
  const durationMin = Math.round(stretchSeconds(elevationData, 0, elevationData.length - 1, rider) / 60)
  return { id: stage.id, name: stage.name, totalDistance, elevationGain: Math.round(gain), durationMin }
}

// Both events visit the same host region. The saved path fixes the finish
// even if the rider's power estimate changes between entry and race day.
export function championshipCourse(edition: number, discipline: 'road' | 'itt', minutes: StageRaceDuration, rider: Rider) {
  const host = WORLD_TOURS[(edition - 1) % WORLD_TOURS.length]
  const stages = regionalStages(host, minutes, rider)
  return stages.find(stage => stage.format === discipline)!
}

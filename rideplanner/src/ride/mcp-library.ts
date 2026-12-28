import { compiledWorld, OPEN_WORLDS } from '../../packages/terrae-worlds'
import { challenge, passport, passportStorage } from '../lib/free-ride/passport'
import { chapter, readJourney } from '../lib/indoor/journeys'
import { matchingSessions, SESSIONS, type Intensity } from '../lib/indoor/ride-workouts'
import { localDate } from '../lib/indoor/workout'
import { ftpSuggestion, readRating } from '../lib/race/rating'
import { paginate, type Page } from './mcp-history'
import { workoutBrief } from './mcp-coach'
import { WORLD_TOURS } from './scenic-tours'
import { hrefFor } from './use-hash-route'

export type LibraryRequest =
  | { name: 'ride_worlds' | 'ride_journey' | 'ride_ftp_review' }
  | { name: 'ride_list_workouts'; args: { minutes?: number; intensity?: Intensity } }
  | { name: 'ride_workout_details'; args: { session: string } }
  | { name: 'ride_passport'; args: { world: string } }
  | { name: 'ride_find_routes'; args: Page & { world?: string; minKm?: number; maxKm?: number; minGainM?: number; maxGainM?: number } }

function link(id: string) {
  return new URL(hrefFor({ name: 'route', id }), location.origin + location.pathname).href
}

export function library(request: LibraryRequest, owner: string, ftp?: number | null) {
  switch (request.name) {
    case 'ride_journey': {
      const j = readJourney(owner)
      return { journey: j && { dream: j.dream, target: j.target, ...chapter(j, localDate()) } }
    }
    case 'ride_ftp_review': {
      const rating = readRating()
      return { currentFtpW: ftp ?? null, raceWatts: rating?.watts ?? null, races: rating?.races ?? 0,
        suggestion: rating && ftp && rating.efforts.some(e => e.estimate > 0) ? ftpSuggestion(rating, ftp) : null }
    }
    case 'ride_list_workouts': return { workouts: matchingSessions(request.args.minutes ?? 0, request.args.intensity ?? 'all').map(session => {
      const { intensity, minutes, peak, steps } = SESSIONS[session]
      return { session, intensity, minutes, peakPctFtp: peak, steps: steps.length }
    }) }
    case 'ride_workout_details': {
      const id = matchingSessions(0, 'all').find(s => s === request.args.session)
      if (!id) throw Error('Choose a session ID from ride_list_workouts.')
      return workoutBrief(id, ftp)
    }
    case 'ride_worlds': return { worlds: WORLD_TOURS.map(t => ({ world: t.world, name: OPEN_WORLDS[t.world].title,
      courses: t.stages.length + 1 + Number(!!t.highRoad), freeRide: link(t.id + '-free') })) }
    case 'ride_passport': {
      const { world } = request.args
      if (!WORLD_TOURS.some(t => t.world === world)) throw Error('Choose a world from ride_worlds.')
      const p = passport(compiledWorld(world), passportStorage())
      return { world, coveredM: p.covered, totalM: p.total, stamps: p.visited.size, jersey: challenge(p) }
    }
    case 'ride_find_routes': {
      const { world, minKm = 0, maxKm = Infinity, minGainM = 0, maxGainM = Infinity } = request.args
      const courses = WORLD_TOURS.filter(t => !world || world === t.world).flatMap(t =>
        [t.signatureRide, t.highRoad, ...t.stages].flatMap(c => {
          if (!c || c.km < minKm || c.km > maxKm || c.ascentM == null || c.ascentM < minGainM || c.ascentM > maxGainM) return []
          return [{ name: c.name, world: t.world, km: +c.km.toFixed(1), gainM: c.ascentM, url: link(c.id) }]
        }))
      return paginate(courses.sort((a,b) => a.km - b.km), request.args)
    }
  }
}

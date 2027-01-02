import { localRaces, type LocalRace } from '../lib/race/race-local'
import { standings } from '../lib/race/stage'
import { computeUcrStandings } from '../lib/race/ucr'
import { CALENDAR_TEMPLATES, type CalendarTerrain } from '../lib/race/world-calendar'
import { calendarEventBySlug, calendarEventStages } from './calendar-courses'
import { previewStage } from './scenic-tours'
import { hrefFor } from './use-hash-route'
import { seriesPreview } from './series-preview'

export type DirectorRequest =
  | { name: 'ride_scout_rivals' }
  | { name: 'ride_find_races'; args: { terrain?: CalendarTerrain; kind?: LocalRace['kind']; maxStageMinutes?: number } }
  | { name: 'ride_race_brief'; args: { slug: string } }

const tactics = {
  flat: 'Stay sheltered in the bunch. Follow a sprint train and save your acceleration for the finish.',
  mountain: 'Start the climb in the front group. Settle into a steady rhythm and save an attack for the final ascent.',
  hilly: 'Move forward before each rise. Follow the strongest move over the last crest.',
  tt: 'Pace the opening conservatively, hold a steady effort alone and build through the final section.',
}

export function debrief(race: LocalRace) {
  const { state, stages, stageResults } = race
  const rider = state.field.riders.find(r => r.isUser)
  if (!rider || !state.done) throw Error('This race has no rider results yet.')
  const { gc, kom, points } = standings(state)
  const index = gc.findIndex(row => row.id === rider.id)
  const rival = gc[index === 0 ? 1 : index - 1]
  const next = stages[state.done]
  const stage = stages[state.done - 1]
  const result = stageResults?.[state.done - 1]?.rows.find(row => row.id === rider.id)
  const margin = rival && Math.abs(gc[index].value - rival.value)
  return {
    raceId: race.clientId, name: race.name, fieldSize: gc.length,
    lastStage: { number: state.done, name: stage?.name, finished: result?.finished ?? null,
      place: result?.finished ? result.position : null, gapSeconds: result?.finished ? result.gap : null },
    gc: race.kind === 'stage' ? {
      rank: index + 1, secondsBehindLeader: gc[index].gap,
      rival: rival && { name: state.field.riders.find(r => r.id === rival.id)?.name, marginSeconds: margin,
        objective: index === 0 ? 'defend' : 'catch' },
      komPoints: kom.find(s => s.id === rider.id)?.value, sprintPoints: points.find(s => s.id === rider.id)?.value,
    } : null,
    nextStage: next ? { number: state.done + 1, name: next.name, distanceM: next.distanceM, gainM: next.gainM,
      tactic: next.format === 'itt' ? tactics.tt : index === 0
        ? 'Stay on the wheel of your nearest GC challenger. Let riders far down the standings chase stage honours.'
        : 'Track the rider one place ahead on GC. Look for a split near the finish and contest available time bonuses.' } : null,
  }
}

export async function director(request: DirectorRequest) {
  if (request.name === 'ride_race_brief') {
    const event = calendarEventBySlug(request.args.slug)
    if (!event) throw Error('Use an event slug from ride_find_races.')
    const stages = calendarEventStages(event).map((course, index) => {
      const terrain = course.format === 'itt' ? 'tt' : event.stages?.[index] ?? event.terrain
      const { elevationGain, durationMin } = previewStage(course)
      return { number: index + 1, name: course.name, terrain, km: +course.km.toFixed(1), gainM: elevationGain,
        estimatedMinutes: durationMin, tactic: tactics[terrain] }
    })
    return { name: event.name, stages, setup: new URL(hrefFor({ name: 'raceNew', calendar: event.slug }),
      location.origin + location.pathname).href }
  }
  const races = await localRaces()
  const { user, riders, playedCalendarMap, seasonYear } = computeUcrStandings(races)
  if (request.name === 'ride_find_races') {
    const { terrain, kind, maxStageMinutes } = request.args
    const events = CALENDAR_TEMPLATES.filter(t => (!kind || t.kind === kind) &&
      (!terrain || terrain === t.terrain || t.stages?.includes(terrain)))
      .map(t => {
        const { longest, minimum, stages } = seriesPreview(t)
        const minutes = minimum === longest ? longest : [45, 30, 20].find(n => n <= (maxStageMinutes || 45)) ?? minimum
        return { slug: t.slug, name: t.name, terrain: t.terrain, kind: t.kind, stages, longestStageMinutes: minutes,
          playedRaceId: playedCalendarMap[t.slug] ?? null }
      }).filter(t => !maxStageMinutes || t.longestStageMinutes <= maxStageMinutes)
      .sort((a, b) => a.longestStageMinutes - b.longestStageMinutes)
    return { seasonYear, events }
  }
  if (!user || !user.races) return { seasonYear, rivals: [], reason: 'Finish a UCR race to establish a comparison.' }
  const rivals = riders.filter(r => !r.isUser && !r.isUserMate && r.races > 0)
    .sort((a, b) => Math.abs(a.rank - user.rank) - Math.abs(b.rank - user.rank)).slice(0, 6)
    .map(r => ({ rosterId: r.rosterId, name: r.name, rank: r.rank, team: r.teamName, specialty: r.personality, points: r.points,
      pointsAheadOfYou: r.points - user.points, form: r.form.state, sharedFinishes: { youAhead: r.h2h.userAhead, rivalAhead: r.h2h.botAhead } }))
  return { seasonYear, rank: user.rank, points: user.points, rivals }
}

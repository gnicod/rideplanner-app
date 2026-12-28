import { plainToInstance } from 'class-transformer'
import { validateSync } from 'class-validator'
import { Between, DataSource, EntityManager } from 'typeorm'
import { User } from '../users/entities/user.entity'
import { Ride } from '../rides/entities/ride.entity'
import { RideSettings } from '../rides/entities/ride-settings.entity'
import { TrainingPlanDto } from '../rides/dto/training-plan.dto'
import { Race } from '../races/entities/race.entity'
import { standings, summarize } from '../races/race-state'

const weekdays = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const minutes = { type: 'integer', enum: [20, 30, 45, 60] }
const rides = { type: 'integer', minimum: 1, maximum: 6 }
const date = { type: 'string', format: 'date' }
const intensity = { type: 'string', enum: ['off', 'recovery', 'endurance', 'tempo', 'intervals', 'automatic'] }
const availability = { type: 'object', additionalProperties: false, minProperties: 1,
  properties: Object.fromEntries(weekdays.map(d => [d, { enum: [...minutes.enum, 'off', 'default'] }])) }
const save = { type: 'boolean', description: 'Only use true after the rider confirms. False previews the change.' }

function tool(name: string, description: string, properties: Record<string, unknown> = {}, required = Object.keys(properties)) {
  return { name: 'ride_' + name, description, annotations: { readOnlyHint: !('save' in properties) },
    inputSchema: { type: 'object', properties, required, additionalProperties: false } }
}
export const tools = [
  tool('connection', 'Check account data coverage and permissions.'),
  tool('get_form', 'Compare the last 7 days to the preceding 7 using synced rides, power and volume. No medical readiness score.'),
  tool('review_training', 'Review the last 28 days of synced workouts and completion.'),
  tool('get_classification', 'Recent account races, GC place, gaps in seconds, jerseys and next stage. Excludes device-only UCR.'),
  tool('race_standings', 'Get GC, points, mountains and young rider tables for an account race.', { id: { type: 'string', format: 'uuid' } }),
  tool('get_week', 'Read the recurring plan, availability and dated overrides. Automatic workouts adapt on the device. Supply any date in the week.', { date }, []),
  tool('plan_week', 'Set recurring goal and weekday availability. Omitted days are off. Keeps dated changes. Supply local start date.', {
    goal: { type: 'string', enum: ['endurance','climbing','ftp','weightLoss'] }, minutes, rides, availability, startsOn: date, save }),
  tool('set_availability', 'Change only supplied weekdays and optionally weekly ride count.', { availability, rides, save }, ['availability','save']),
  tool('update_workout', 'Override one date or restore automatic scheduling. Recovery rules still apply.', { date, intensity, save }),
  tool('set_event', 'Set an event date for tapering. Null clears it.', { date: { anyOf: [date, { type: 'null' }] }, save }),
]
type Args = Record<string, any>
const fail = (): never => { throw new Error('Invalid arguments or unavailable plan') }
function checkDate(value: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || new Date(value).toISOString().slice(0,10) !== value) fail()
  return value
}

export function changePlan(plan: TrainingPlanDto | null, name: string, a: Args) {
  if (typeof a.save !== 'boolean') return fail()
  if (name === 'ride_plan_week') {
    plan = { ...plan, goal: a.goal, startsOn: checkDate(a.startsOn), rides: a.rides, minutes: a.minutes, days: [], dayMinutes: Array(7).fill(0) }
  }
  if (!plan) return fail()
  const next = structuredClone(plan)
  if (name === 'ride_set_availability' || name === 'ride_plan_week') {
    const days = new Set(next.days)
    const times = next.dayMinutes ?? Array(7).fill(0)
    if (!a.availability || !Object.keys(a.availability).length) return fail()
    for (const [key, value] of Object.entries(a.availability)) {
      const i = weekdays.indexOf(key)
      if (i < 0 || !availability.properties[key].enum.includes(value as number)) return fail()
      if (value === 'off') days.delete(i)
      else days.add(i)
      times[i] = typeof value === 'number' ? value : 0
    }
    next.days = [...days].sort()
    next.dayMinutes = times
    if (a.rides !== undefined) next.rides = a.rides
  } else if (name === 'ride_set_event') {
    if (a.date === null) delete next.eventDate
    else next.eventDate = checkDate(a.date)
  } else if (name === 'ride_update_workout') {
    const when = checkDate(a.date)
    if (!intensity.enum.includes(a.intensity)) return fail()
    next.changes = (next.changes ?? []).filter(c => c.date !== when)
    if (a.intensity !== 'automatic') next.changes.push({ date: when, intensity: a.intensity })
  } else return fail()
  const dto = plainToInstance(TrainingPlanDto, next)
  if (validateSync(dto, { whitelist: true, forbidNonWhitelisted: true }).length || dto.rides > dto.days.length) return fail()
  return dto
}

async function week(tx: EntityManager, owner: string, name: string, a: Args) {
  if (a.save) await tx.findOneOrFail(User, { where: { id: owner }, lock: { mode: 'pessimistic_write' } })
  let plan = (await tx.findOneBy(RideSettings, { userId: owner }))?.trainingPlan ?? null
  if (name !== 'ride_get_week') {
    plan = changePlan(plan, name, a)
    if (a.save) await tx.save(RideSettings, { userId: owner, trainingPlan: plan })
  }
  const start = new Date(a.date === undefined || a.date === null ? Date.now() : checkDate(a.date))
  start.setUTCDate(start.getUTCDate() - (start.getUTCDay()+6)%7)
  const calendar = weekdays.map((weekday, i) => {
    const date = new Date(+start + i*86400000).toISOString().slice(0,10)
    return { date, weekday, availableMinutes: plan?.days.includes(i) ? plan.dayMinutes?.[i] || plan.minutes : 0,
      override: plan?.changes?.find(c => c.date === date)?.intensity ?? null }
  })
  return { plan, calendar, saved: a.save === true }
}

export async function execute(db: DataSource, owner: string, write: boolean, name: string, a: Args) {
  const spec = tools.find(t => t.name === name)
  if (!spec || !a || typeof a !== 'object' || Array.isArray(a) ||
      Object.keys(a).some(k => !Object.hasOwn(spec.inputSchema.properties,k)) ||
      spec.inputSchema.required.some(k => !Object.hasOwn(a,k)) || (!write && !spec.annotations.readOnlyHint)) return fail()
  if (name === 'ride_connection') return { write, source: 'Ride account only. No local-only data or external services.' }
  if (name === 'ride_get_classification' || name === 'ride_race_standings') {
    const repo = db.getRepository(Race)
    if (name === 'ride_race_standings') {
      if (typeof a.id !== 'string' || !/^[a-f0-9-]{36}$/i.test(a.id)) return fail()
      const { state } = await repo.findOneOrFail({ where: { id: a.id, userId: owner }, select: { state: true } })
      return { riderId: state.field.riders.find(r => r.isUser)?.id, ...standings(state) }
    }
    const rows = await repo.find({ where: { userId: owner }, order: { updatedAt: 'DESC' }, take: 30,
      select: { id: true, name: true, state: true, updatedAt: true, status: true } })
    return rows.map(({ id, name, state, status, updatedAt }) => ({ id, name, status, updatedAt, ...summarize(state) }))
  }
  if (name === 'ride_get_form' || name === 'ride_review_training') {
    const now = Date.now(), period = 7 * 86400000
    const rows = await db.getRepository(Ride).find({
      where: { userId: owner, startedAt: Between(new Date(now - 4*period), new Date(now)) },
      select: { startedAt: true, movingS: true, distanceM: true, achievements: true }, order: { startedAt: 'DESC' },
    })
    if (name === 'ride_review_training') return rows.map(({ startedAt, movingS, distanceM, achievements }) =>
      ({ startedAt, movingS, distanceM, review: achievements?.review, race: achievements?.race }))
    const summary = (i: number) => {
      const week = rows.filter(r => Math.floor((now - +r.startedAt)/period) === i)
      return { rides: week.length, minutes: Math.round(week.reduce((n,r) => n+r.movingS,0)/60),
        km: Math.round(week.reduce((n,r) => n+r.distanceM,0)/100)/10,
        best20minW: Math.max(0, ...week.map(r => r.achievements?.power?.[4] ?? 0)) || null }
    }
    return { last7Days: summary(0), previous7Days: summary(1), lastRide: rows[0]?.startedAt ?? null }
  }
  return db.transaction(tx => week(tx, owner, name, a))
}

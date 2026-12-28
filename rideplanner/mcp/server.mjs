import { randomBytes, randomUUID } from 'node:crypto'
import { McpServer } from '@modelcontextprotocol/server'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { WebSocketServer } from 'ws'
import * as z from 'zod/v4'

const ride = new URL(process.env.RIDE_URL || 'https://rideplanner.app/ride/')
ride.searchParams.set('mcp', '1')
const bridge = new WebSocketServer({ host: '127.0.0.1', port: 0, maxPayload: 65536,
  verifyClient: ({ origin }) => origin === ride.origin })
await new Promise(resolve => bridge.once('listening', resolve))
let peer, pairing, pending

bridge.on('connection', socket => {
  const expiry = setTimeout(() => socket.terminate(), 5000)
  socket.on('error', () => socket.terminate())
  socket.on('close', () => {
    clearTimeout(expiry)
    if (peer !== socket) return
    peer = undefined
    pending?.finish({ error: 'Ride disconnected. Check the calendar before retrying a save.' })
  })
  socket.on('message', raw => {
    try {
      const msg = JSON.parse(raw.toString())
      if (socket !== peer) {
        if (peer || !pairing || Date.now() >= pairing.until || msg.code !== pairing.code) return socket.close()
        clearTimeout(expiry)
        peer = socket
        pairing = undefined
        socket.send(JSON.stringify({ connected: true }))
      } else if (pending && msg.id === pending.id) pending.finish(msg)
    } catch { socket.close() }
  })
})

function call(name, args) {
  if (!peer) {
    if (!pairing || Date.now() >= pairing.until) {
      pairing = { code: bridge.address().port + '-' + randomBytes(16).toString('hex'), until: Date.now() + 300000 }
    }
    return { error: 'Open Ride in your usual browser profile and enter the one-time code within five minutes. Keep that tab open and retry.',
      url: ride.href, code: pairing.code }
  }
  if (pending) return { error: 'Wait for the current Ride request to finish.' }
  return new Promise(resolve => {
    const id = randomUUID()
    const timer = setTimeout(() => pending.finish({ error: 'Ride timed out. Check the calendar before retrying a save.' }), 30000)
    pending = { id, finish({ error, result }) {
      clearTimeout(timer)
      pending = undefined
      resolve(error ? { error } : result)
    } }
    peer.send(JSON.stringify({ id, name, args }))
  })
}

const duration = z.literal([20, 30, 45, 60])
const availability = z.strictObject(Object.fromEntries(
  ['mon','tue','wed','thu','fri','sat','sun'].map(day => [day, z.union([duration, z.enum(['off', 'default'])]).optional()])
)).describe('Recurring weekday changes. Minutes enable that day, off removes it, default enables it with the usual duration.')
const page = { offset: z.int().nonnegative().default(0), limit: z.int().min(1).max(25).default(10) }
const period = { days: z.literal([28, 90]).default(28), end: z.iso.date().optional().describe('Last day, defaults to today') }
const id = z.string().min(1).max(160)
const save = z.boolean().default(false).describe('Preview by default. Set true only when the rider requests saving.')
const date = z.iso.date().describe('Local date YYYY-MM-DD')
function createServer() {
  const server = new McpServer({ name: 'ride-mcp-server', version: '1.0.0' })
  function tool(name, description, fields = {}, write = false) {
    server.registerTool(name, { description, inputSchema: z.strictObject(fields),
      annotations: { readOnlyHint: !write, openWorldHint: true, ...(write && { destructiveHint: true }) },
    }, async args => {
      const data = await call(name, args)
      return { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data, isError: !!data.error }
    })
  }
  tool('ride_get_form', 'Get current training form, fitness, fatigue, readiness and actual training this week. Missing metrics are unknown.')
  tool('ride_get_classification', 'Get your current Ride UCR season rank, points, recent places and team standing.')
  tool('ride_get_week', 'Read the adaptive Monday–Sunday training calendar for the week containing date. Defaults to this week.', { date: date.optional() })
  tool('ride_plan_week', 'Preview or save a recurring Ride Coach goal starting today. Replaces weekly preferences and keeps date exceptions.', {
    goal: z.enum(['endurance', 'climbing', 'ftp', 'weightLoss']), minutes: duration, availability: availability.optional(),
    rides: z.int().min(1).max(6), days: z.array(z.int().min(0).max(6)).min(1).max(7).describe('Distinct available weekdays, Monday 0 through Sunday 6'), save,
  }, true)
  tool('ride_update_workout', 'Preview or save one date’s workout intensity in an existing plan. Coach chooses the workout and may rebalance the week. Use automatic to clear an override.', {
    date, intensity: z.enum(['off', 'recovery', 'endurance', 'tempo', 'intervals', 'automatic']), save,
  }, true)
  tool('ride_coach_today', 'Recommend today’s workout or rest from Coach, readiness and the plan. Returns intervals in percent FTP and watts when known.')
  tool('ride_review_training', 'Compare the last seven days with the prior seven and review workout completion and target adherence.')
  tool('ride_set_event', 'Preview or save a target race date on an existing training plan. Coach protects event day and eases the preceding two days. Use null to clear. Does not enter a race.', {
    date: date.nullable(), save,
  }, true)
  tool('ride_scout_rivals', 'Compare nearby UCR opponents by points, specialty, form and shared race results.')
  tool('ride_find_races', 'Find playable UCR events by terrain and estimated time per stage. Returns event slugs for race briefings.', {
    terrain: z.enum(['flat', 'hilly', 'mountain', 'tt']).optional(),
    kind: z.enum(['one-day', 'stage']).optional(), maxStageMinutes: z.int().positive().optional(),
  })
  tool('ride_race_brief', 'Prepare stage-by-stage tactics and a setup link for an event from ride_find_races. Does not start a race.', {
    slug: z.string().min(1).max(80),
  })
  tool('ride_race_debrief', 'Review the latest ridden race or a specific saved race by raceId, including results, GC gaps and next-stage tactics.', {
    raceId: z.string().min(1).max(128).optional(),
  })
  tool('ride_connection', 'Check paired site, device vs account, plan permissions and data availability before interpreting history.')
  tool('ride_set_availability', 'Change only specified weekdays on the current recurring plan. Use rides to adjust the weekly target if needed.', {
    availability, rides: z.int().min(1).max(6).optional(), save,
  }, true)
  tool('ride_move_workout', 'Move or swap workouts within one week, resizing to each destination day. Preview first.', { from: date, to: date, save }, true)
  tool('ride_training_block', 'Project the existing plan over upcoming weeks with scheduled minutes and shortfalls.', { weeks: z.int().min(1).max(8).default(4) })
  tool('ride_list_workouts', 'Browse native workouts by time and intensity.', { minutes: duration.optional(), intensity: z.enum(['recovery','endurance','tempo','intervals']).optional() })
  tool('ride_workout_details', 'Inspect a library workout by session ID with cadence, FTP percentages and available watt targets.', { session: id })
  tool('ride_journey', 'Check the active Ride journey, current chapter, weekly streak and upcoming focus.')
  tool('ride_ftp_review', 'Compare configured FTP with recent device race estimates and confidence. Does not change FTP.')
  tool('ride_activities', 'List activities from Ride history, newest first. Returns activity IDs for details.', { ...period, ...page })
  tool('ride_activity_details', 'Review one activity by ID using the same period as ride_activities. Excludes GPS tracks.', { ...period, activityId: id })
  tool('ride_power_curve', 'Best recorded watts for six durations using device samples within the period.', period)
  tool('ride_zone_totals', 'Summarize measured Intervals.icu power and heart rate zone time in seconds.', period)
  tool('ride_load_trend', 'Review weekly trends in training time, form, fitness, fatigue and readiness. Missing measurements stay null.', period)
  tool('ride_race_list', 'List races saved on this device or account with progress and IDs, most recent first.', { ...page, activeOnly: z.boolean().default(false) })
  tool('ride_stage_results', 'Review finishers, gaps and your result for a completed stage. Stages start at 1.', { raceId: id, stage: z.int().positive(), ...page })
  tool('ride_leaderboard', 'Browse the paired device UCR standings and find rider IDs by name.', { ...page, search: id.optional() })
  tool('ride_team_standings', 'Get UCR team rankings and top scorers on the paired device.')
  tool('ride_rider_profile', 'Inspect a UCR rider by rosterId, specialty and results, including simulated races.', { rosterId: id })
  tool('ride_championships', 'Check world championship eligibility, discipline and current champions.')
  tool('ride_worlds', 'List Ride worlds, course counts and free ride links.')
  tool('ride_find_routes', 'Find built-in courses by world ID, distance and ascent. Returns Ride links.', {
    world: id.optional(), minKm: z.number().nonnegative().optional(), maxKm: z.number().positive().optional(),
    minGainM: z.number().nonnegative().optional(), maxGainM: z.number().nonnegative().optional(), ...page,
  })
  tool('ride_passport', 'Check explored distance, stamps and jersey requirements in a Ride world.', { world: id })
  function briefing(name, title, text) {
    server.registerPrompt(name, { title }, () => ({
      messages: [{ role: 'user', content: { type: 'text', text } }],
    }))
  }
  briefing('ride_daily_coach', 'Daily coaching check-in',
    'Act as my cycling coach. Call ride_get_form, ride_review_training, ride_get_week and ride_coach_today in sequence. Explain today’s decision using my recent training and readiness, then give the workout blocks or rest guidance and one adjustment for the week. Respect recovery and event days. Flag missing data. Preview any change and wait for my request to save.')
  briefing('ride_directeur_sportif', 'Race strategy meeting',
    'Act as my directeur sportif. Read ride_get_classification, ride_scout_rivals, ride_race_debrief and ride_coach_today in sequence. For an active tour, identify my closest GC threat, the time gap and the next-stage objective. Otherwise use ride_find_races and ride_race_brief to propose a suitable event and tactics. Distinguish season rivals from confirmed starters. Respect recovery and leave my plan unchanged.')
  briefing('ride_weekly_review', 'Weekly planning meeting',
    'Check ride_connection, ride_load_trend, ride_zone_totals, ride_get_week and ride_training_block in sequence. Explain coverage gaps. Compare recent training with available weekday minutes and propose an achievable schedule. Preview edits without saving.')
  briefing('ride_season_review', 'Season review',
    'Check ride_connection, ride_race_list, ride_get_classification, ride_team_standings and ride_championships in sequence. Explain any missing account results and suggest one racing goal based on recorded finishes.')
  return server
}

process.stdin.on('end', () => {
  for (const socket of bridge.clients) socket.terminate()
  bridge.close()
})
serveStdio(createServer)

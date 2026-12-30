import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../hooks/use-auth'
import { canSync } from '../lib/access'
import { listRaces, type RaceListItem } from '../ride/ride-races'
import { tourCourse, WORLD_RIDES } from '../ride/scenic-tours'
import { OPEN_WORLDS } from '../../packages/terrae-worlds'
import { getScenicRide, scenicIdFromRouteId, SCENIC_RIDES, type ScenicRideSpec } from '../ride/scenic-rides'
import { navigate } from '../ride/use-hash-route'
import { connect } from './link'
import type { WorkoutPreview } from '../components/indoor/use-workout-preview'
import { localDate } from '../lib/indoor/workout'
import { queueWorkout } from '../lib/indoor/erg-selection'
import { rideWorkout, SESSIONS, type RideSession } from '../lib/indoor/ride-workouts'
import { useRideFtp } from '../hooks/use-ride-ftp'
import { registerIndoorStrings } from '../components/indoor/strings'
import type { LaunchMenu, WorkoutLaunch } from './protocol'
import type { IndoorRide } from '../components/indoor/use-indoor-ride'

function isRideSession(value: unknown): value is RideSession {
  return typeof value === 'string' && Object.hasOwn(SESSIONS, value)
}

// The socket ID scopes an index to one menu. Replace the connection whenever
// the choices change so a delayed tap cannot start a different race or mode.
function Launcher({ phase, name, choices, cards, workouts, devices, launch }: LaunchMenu & { name: string; launch(index: number, workout?: WorkoutLaunch): void }) {
  const { getToken, user } = useAuth()
  const owner = user?.sub
  const latest = useRef(launch)
  useLayoutEffect(() => { latest.current = launch })
  useLayoutEffect(() => {
    if (!owner || !canSync(owner)) return
    const hash = location.hash
    let client: ReturnType<typeof connect> | undefined
    function update() {
      client?.disconnect()
      if (document.hidden || hash !== location.hash || !canSync(owner)) return
      const socket = connect('launcher', '', () => {}, { name, getToken, menu: { phase, choices, cards, workouts, devices } })
      client = socket
      function select(index: number, workout?: WorkoutLaunch) {
        if (!socket.connected || document.hidden || hash !== location.hash || !canSync(owner)) return
        if (!Number.isInteger(index) || index < 0 || index >= choices.length) return
        socket.disconnect()
        latest.current(index, workout)
      }
      socket.on('launchRace', index => select(index))
      socket.on('launchWorkout', (index, session, mode) => {
        if (workouts !== 'enabled' || cards?.[index]?.kind !== 'free' || !isRideSession(session) ||
            (mode !== 'group' && mode !== 'pacer' && mode !== 'erg')) return
        select(index, { session, mode })
      })
    }
    update()
    document.addEventListener('visibilitychange', update)
    return () => {
      document.removeEventListener('visibilitychange', update)
      client?.disconnect()
    }
  }, [getToken, owner, name, phase, choices, cards, workouts, devices])
  return null
}

// The Ride library ships regional artwork, including for scenic routes
// that have no individual thumbnail.
function coverFor(ride?: ScenicRideSpec) {
  if (!ride) return 'alps'
  if (ride.tour === 'jura') return 'jura'
  if (ride.tour === 'tdf') {
    const n = ride.stageNumber ?? 1
    return n <= 2 ? 'atlantic' : n <= 6 ? 'ardennes' : n <= 8 ? 'jura' :
      n <= 11 ? 'pyrenees' : n <= 15 ? 'provence' : n <= 18 ? 'alps' : 'jura'
  }
  if (ride.tour === 'world-icons') return ['japan', 'cappadocia', 'tuscany', 'dolomites', 'greece'][(ride.stageNumber ?? 1) - 1] ?? 'alps'
  if (ride.tour === 'dreamscapes') return ['iceland', 'japan', 'utah'][(ride.stageNumber ?? 1) - 1] ?? 'utah'
  return ride.id === 'vallter-ghibli' ? 'pyrenees' : 'catalunya'
}

function remainingStages(items: RaceListItem[], raceId?: string) {
  return items.flatMap(item => {
    const { clientId, name, stages, done } = item.where === 'local'
      ? { ...item.race, stages: item.race.stages.length, done: item.race.state.done } : item
    if (done >= stages || (raceId && raceId !== clientId)) return []
    const stage = item.where === 'local' ? item.race.stages[done] : undefined
    const cover = stage && tourCourse(stage.routeId)?.world?.id
      || coverFor(getScenicRide(scenicIdFromRouteId(stage?.routeId ?? '') ?? ''))
    return [{ label: name.slice(0, 120),
      card: { kind: 'stage' as const, cover, detail: 'Stage ' + (done + 1) + ' of ' + stages },
      route: { name: 'stage' as const, id: clientId, n: done + 1 } }]
  })
}

export default function RaceLauncher({ raceId, today, date, destination }: {
  raceId?: string
  today?: WorkoutPreview | null
  date?: string
  destination?: string
}) {
  const { getToken, user } = useAuth()
  registerIndoorStrings()
  const { t } = useTranslation()
  const ftp = useRideFtp(user?.sub)
  const [saved, setSaved] = useState<RaceListItem[]>([])
  useEffect(() => {
    let live = true
    void listRaces(getToken, true).then(items => { if (live) setSaved(items) }).catch(() => {})
    return () => { live = false }
  }, [getToken, user?.sub])
  const options = useMemo(() => {
    const free = WORLD_RIDES.map(r => {
      const cover = r.world!.id
      return { label: OPEN_WORLDS[cover].title, card: { kind: 'free' as const, cover, detail: 'Open world' },
        route: { name: 'route' as const, id: r.id } }
    })
    const quick = SCENIC_RIDES.map(r => ({
      label: t(r.titleKey),
      card: { kind: 'race' as const, cover: coverFor(r), detail: r.distanceKm + ' km · ↑ ' + r.elevationGainM + ' m · ' + r.durationMin + ' min' },
      route: { name: 'scenic' as const, id: r.id, race: true },
    }))
    // Only the coach's scheduled quick start is eligible. Keep the actual plan,
    // power targets and any duration adjustments on the riding computer.
    const recommended = today?.start && date === localDate() ? [{
      label: today.name.slice(0, 160),
      card: { kind: 'today' as const, cover: 'today', detail: (today.minutes + ' min · ' + destination).slice(0, 100) },
      start: today.start,
    }] : []
    return [...recommended, ...quick, ...free, ...remainingStages(saved, raceId)].slice(0, 100)
  }, [saved, raceId, t, today, date, destination])
  const choices = useMemo(() => options.map(o => o.label), [options])
  const cards = useMemo(() => options.map(o => o.card), [options])
  const workouts = rideWorkout('form', '', ftp) ? 'enabled' : 'needsFtp'
  return <Launcher cards={cards} workouts={workouts} phase="choose" name={raceId ? 'Race page' : 'Ride home'}
    choices={choices} launch={(i, pick) => {
      const option = options[i]
      if ('start' in option) {
        if (!pick && date === localDate()) option.start()
        return
      }
      const route = option.route
      if (pick) {
        const workout = rideWorkout(pick.session, t('indoor.sessions.' + pick.session), ftp)
        if (!workout || route.name !== 'route') return
        queueWorkout(route.id, { workout, mode: pick.mode })
      }
      navigate(route)
    }} />
}

const sensors = { trainer: 'Trainer', power: 'Power meter', hr: 'Heart rate', cadence: 'Cadence' } as const

export function RideStart({ ride, name, race }: { ride: IndoorRide; name: string; race: boolean }) {
  const { pick, snap, session } = ride
  const [permission, setPermission] = useState(true)
  // The socket closes on selection. Even a denied retry with unchanged status
  // must publish a fresh menu so another tap can reach the PC.
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const erg = pick?.mode === 'erg'
  const canStart = (s: IndoorRide['snap']) => s.supported && s.powerFrom !== null &&
    (!erg || (s.trainer.link.status === 'connected' && s.trainer.control === 'ok'))
  const live = canStart(snap)
  const mode = pick ? 'workout' : race ? 'race' : 'free ride'
  const lines: string[] = []
  let saved = false
  if (snap.supported) {
    for (const kind of Object.keys(sensors) as (keyof typeof sensors)[]) {
      const state = snap[kind].link.status
      const known = snap.remembered.some(r => r.kind === kind)
      if (state === 'idle' && !known) continue
      if (known && (state === 'idle' || state === 'failed')) saved = true
      const status = { idle: 'Saved', failed: 'Wake device and retry', lost: 'Reconnecting…', connecting: 'Connecting…', connected: 'Connected' }
      lines.push(sensors[kind] + ' · ' + status[state])
    }
    if (erg && !live) lines.push(snap.trainer.control === 'refused'
      ? 'ERG control unavailable. Close other trainer apps and reconnect on the PC.'
      : 'ERG needs a controllable trainer.')
    if (!snap.powerFrom && !saved) lines.push('Connect a trainer or power meter for a live ride.')
    if (saved && !permission) lines.push('Bluetooth permission needed. Reconnect on the PC.')
    if (ride.setupOpen) lines.push('For new devices, select Connect trainer or Add sensors on the PC.')
  } else lines.push('Bluetooth unavailable on the PC. Use a supported browser or simulate.')
  const retry = saved && !busy
  const setup = snap.supported && !ride.setupOpen && !busy
  const actions = useMemo(() => [
    ...(live ? [{ label: erg ? 'Start ERG workout' : 'Start ' + mode + (snap.powerFrom === 'power' ? ' with power meter' : ' with trainer'), action: 'start' }] : []),
    ...(retry ? [{ label: 'Connect saved devices', action: 'connect' }] : []),
    ...(setup ? [{ label: 'Open device setup on PC', action: 'setup' }] : []),
    { label: erg ? 'Simulate with a pacer' : 'Start simulated ' + mode, action: 'simulate' },
  ], [live, erg, mode, snap.powerFrom, retry, setup])
  const choices = useMemo(() => actions.map(a => a.label), [actions])
  return <Launcher key={attempt} phase="ready" name={pick ? pick.workout.name + ' · ' + pick.mode.toUpperCase() : name}
    devices={lines.join('\n')} choices={choices} launch={index => {
      switch (actions[index].action) {
        case 'start':
          if (canStart(session.getSnapshot())) ride.start()
          break
        case 'connect':
          setBusy(true)
          void session.connectSaved().then(setPermission, () => setPermission(false)).finally(() => {
            setBusy(false)
            setAttempt(n => n + 1)
          })
          break
        case 'setup': ride.openSetup(); break
        case 'simulate': ride.rideWithout(); break
      }
    }} />
}

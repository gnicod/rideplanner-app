import { useEffect, useState, useSyncExternalStore } from 'react'
import { Bike, Bluetooth, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../hooks/use-auth'
import { useRouteStore } from '../store/route-store'
import { getSharedSession } from '../lib/indoor/shared-session'
import { intervalsContext } from '../lib/indoor/intervals'
import { dailyPick } from '../lib/indoor/daily-coach'
import { readHistory } from '../lib/indoor/plan-sync'
import { queueWorkout } from '../lib/indoor/erg-selection'
import { rideWorkout } from '../lib/indoor/ride-workouts'
import { navigate } from './use-hash-route'
import { localDate } from '../lib/indoor/workout'

export function TrainerLink() {
  const { t } = useTranslation()
  const [session] = useState(getSharedSession)
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot)
  const connected = snap.trainer.link.status === 'connected'
  const title = t(connected ? 'rideApp.hub.trainer' : 'rideApp.hub.pair')
  return <a href="#/devices" title={title} aria-label={title} data-testid="trainer-status"
    className={'inline-flex min-h-11 min-w-11 items-center justify-center gap-1 px-2 text-sm ' + (connected ? 'text-accent' : 'text-text-muted')}>
    <Bluetooth size={16} /><span className="hidden max-w-28 text-center leading-tight md:inline lg:hidden xl:inline">{title}</span>
  </a>
}

export function RideShortcuts({ route }: { route: string }) {
  const { t } = useTranslation()
  const { user, getToken, isAuthenticated } = useAuth()
  const owner = isAuthenticated ? user?.sub : undefined
  const ftp = useRouteStore(s => owner ? s.currentUser?.ftpW : null)
  const [group, setGroup] = useState<{ owner: string; date: string; easy: boolean }>()
  const date = localDate()
  useEffect(() => {
    if (!owner || !ftp) return
    let live = true
    void readHistory(owner, getToken, ftp, intervalsContext(getToken, date))
      .then(history => {
        const readiness = history.direct?.readiness
        if (!live || readiness?.verdict === 'rest') return
        const pick = dailyPick(history.rides, 30, history.asOf, readiness?.verdict === 'easy')
        if (pick.reason !== 'completed') setGroup({ owner, date, easy: pick.id === 'recovery' })
      })
    return () => { live = false }
  }, [owner, getToken, date, ftp])
  const easy = group?.easy
  const plan = group && group.owner === owner && group.date === date &&
    rideWorkout(easy ? 'recovery' : 'easy', t(easy ? 'rideApp.hub.easyGroup' : 'rideApp.hub.pace'), ftp)
  return <div className="mt-4 flex flex-wrap gap-2">
    {plan && <button type="button" className="inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-4 font-bold text-black"
      data-testid="world-group" onClick={() => {
        queueWorkout(route, { workout: plan, mode: 'group' })
        navigate({ name: 'route', id: route })
      }}>
      <Users size={17} />{plan.name} · {plan.steps[0].wattsStart} W · 30 min
    </button>}
    <a className="inline-flex min-h-12 items-center gap-2 rounded-full border border-white/40 bg-black/50 px-4 font-semibold" href="#/workouts">
      <Bike size={17} />{t('rideApp.navWorkouts')}
    </a>
  </div>
}

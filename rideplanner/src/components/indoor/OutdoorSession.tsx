import { BUTTON_COMPACT as BTN } from '../ui/styles'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, MapPin, Mountain, Send } from 'lucide-react'
import { cadenceLabel } from '../../lib/indoor/cadence-target'
import { useAuth } from '../../hooks/use-auth'
import { request } from '../../lib/indoor/coach-request'
import { gpx, loopPoints, routeTarget, suitability } from '../../lib/indoor/coach-routes'
import { queueWorkout, type WorkoutPick } from '../../lib/indoor/erg-selection'
import { fitWorkout } from '../../lib/indoor/fit-workout'
import { localDate, type IndoorWorkout } from '../../lib/indoor/workout'
import { apiClient } from '../../services/api-client'
import { lastWorld } from '../../ride/world-selection'
import { navigate } from '../../ride/use-hash-route'
import { RouteTrace } from './RouteTrace'


function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.download = name
  link.href = URL.createObjectURL(blob)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

function OutdoorTools({ workout }: { workout: IndoorWorkout }) {
  const { t } = useTranslation()
  const { getToken } = useAuth()
  const [send, setSend] = useState<'ready' | 'confirm' | 'busy' | 'sent' | 'failed' | 'grant'>('ready')
  const [date, setDate] = useState(workout.date)
  const [route, setRoute] = useState<{ points: number[][]; km: number; gain: number | null }>()
  const [building, setBuilding] = useState<'idle' | 'busy' | 'error'>('idle')
  const [angle, setAngle] = useState(0)
  async function generate() {
    setBuilding('busy')
    setRoute(undefined)
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000, maximumAge: 60000 }))
      const start = { lat: pos.coords.latitude, lng: pos.coords.longitude }
      const target = routeTarget(workout)
      const candidates = await Promise.allSettled([angle, angle + Math.PI].map(async bearing => {
        const data = await apiClient.calculateRoute(loopPoints(start, target, bearing), 'brouter', 'road', undefined, AbortSignal.timeout(25000))
        const points = data.coordinates
        if (!points?.length || !(data.totalDistance > 500) || points.some(p => !p.slice(0, 2).every(Number.isFinite))) throw new Error()
        let gain: number | null = null
        for (let i = 1; i < data.elevationData.length; i++) {
          const prev = data.elevationData[i - 1].elevation
          const next = data.elevationData[i].elevation
          if (prev != null && next != null) gain = (gain ?? 0) + Math.max(0, next - prev)
        }
        const km = data.totalDistance / 1000
        return { points, km, gain, score: suitability(target, km, gain ?? 0) }
      }))
      const best = candidates.flatMap(r => r.status === 'fulfilled' ? [r.value] : []).sort((a, b) => a.score - b.score)[0]
      if (!best) throw new Error()
      setRoute(best)
      setBuilding('idle')
    } catch { setBuilding('error') }
    setAngle(angle + Math.PI / 3)
  }
  async function sync() {
    setSend('busy')
    const result = await request<{ sent: boolean }>('/intervals/workout', getToken, {
      method: 'POST', body: JSON.stringify({ date, name: workout.name || 'RidePlanner',
        steps: workout.steps.map(s => ({ seconds: s.durationSec, start: s.wattsStart, end: s.wattsEnd, free: s.kind === 'freeride' })) }),
    })
    setSend(result.ok && result.data.sent ? 'sent' : !result.ok && [404, 409].includes(result.status) ? 'grant' : 'failed')
  }
  return <div className="grid gap-3 text-sm">
    <ol className="divide-y divide-border">
      {workout.steps.map(step => <li key={step.index} className="flex items-center justify-between gap-2 py-2 tabular-nums">
        <span>{Math.floor(step.durationSec / 60)}:{String(step.durationSec % 60).padStart(2, '0')}</span>
        <span>{step.kind === 'freeride' ? t('rideApp.freeRide') : step.wattsStart + (step.wattsEnd === step.wattsStart ? '' : ' → ' + step.wattsEnd) + ' W'}</span>
        {step.cadence && <span>{cadenceLabel(step.cadence)}</span>}
      </li>)}
    </ol>
    <button type="button" className={BTN} onClick={generate} disabled={building === 'busy'}>
      <MapPin size={16} />{t(building === 'busy' ? 'rideApp.loading' : 'rideApp.hub.loop')}
    </button>
    {building === 'error' && <p role="alert">{t('rideApp.hub.loopError')}</p>}
    {route && <>
      <RouteTrace points={route.points} />
      <p>{route.km.toFixed(1)} km {route.gain !== null && ' · ↗ ' + Math.round(route.gain) + ' m'} · {t('rideApp.hub.check')}</p>
      <button type="button" className={BTN} onClick={() => download(new Blob([gpx(route.points)], { type: 'application/gpx+xml' }), 'rideplanner.gpx')}>GPX <Download size={15} /></button>
    </>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className={BTN} onClick={() => download(new Blob([fitWorkout(workout)], { type: 'application/octet-stream' }), 'rideplanner-' + workout.date + '.fit')}>
        <Download size={16} /> FIT
      </button>
      <button type="button" className={BTN} disabled={send === 'busy'} onClick={() => setSend('confirm')}>
        <Send size={15} /> Garmin / Wahoo
      </button>
    </div>
    {send === 'confirm' && <>
      <p>{t('rideApp.hub.sendInfo')}</p>
      <input type="date" aria-label={t('rideApp.hub.date')} className="min-h-11 min-w-0 rounded-lg bg-bg-card px-2"
        value={date} min={localDate()} onChange={event => setDate(event.target.value)} />
      <button type="button" disabled={!date || date < localDate()} className={BTN + ' text-accent'} onClick={sync}>{t('rideApp.hub.send')}</button>
    </>}
    {send !== 'ready' && send !== 'confirm' && <p role="status">{t('rideApp.hub.' + send)}
      {send === 'grant' && <a className="ml-1 underline" href="#/connections">{t('rideApp.connections')}</a>}
    </p>}
  </div>
}

export function OutdoorSession({ workout, onPick, adapted }: {
  workout: IndoorWorkout
  onPick?(pick: WorkoutPick): void
  adapted?: boolean
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [showStage, setStage] = useState(false)
  const match = useMemo(() => {
    if (!showStage) return null
    const target = routeTarget(workout)
    return lastWorld().stages.map(stage => ({ stage, score: suitability(target, stage.km, stage.ascentM ?? 0) }))
      .sort((a, b) => a.score - b.score)[0]?.stage
  }, [showStage, workout])
  return <div className={onPick ? 'contents' : 'grid min-w-0 gap-2'}>
    <div className="contents">
      <button type="button" className={BTN + ' bg-sky-400/10 text-sky-300'} aria-expanded={open}
        onClick={() => setOpen(!open)}>{t('rideApp.hub.outside')}</button>
      {onPick && <button type="button" className={BTN + ' col-span-2 row-start-3'} aria-expanded={showStage} onClick={() => setStage(!showStage)}>
        <Mountain size={16} />{t('rideApp.hub.match')}
      </button>}
    </div>
    {match && <button type="button" className={BTN + ' col-span-2 flex-wrap py-2'} onClick={() => {
      queueWorkout(match.id, { workout, mode: 'group', adapted })
      navigate({ name: 'route', id: match.id })
    }}>
      {match.name} · {match.km.toFixed(1)} km · ↗ {match.ascentM} m
      <span className="text-accent">{t('indoor.wkGroup')}</span>
    </button>}
    {open && <div className={onPick ? 'col-span-2 min-w-0 rounded-xl bg-bg-sunken p-3' : ''}>
      <OutdoorTools workout={workout} />
    </div>}
  </div>
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { Trophy, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ElevationPoint } from '../../types'
import { useRouteClimbs } from '../../hooks/use-climb-names'
import { totalGain } from '../../lib/elevation-gain'
import { chapter, credit, readJourney } from '../../lib/indoor/journeys'
import { summarizeRide } from '../../lib/indoor/daily-coach'
import { localDate } from '../../lib/indoor/workout'
import { writeActivityFit } from '../../lib/indoor/fit-activity'
import { climbTable, clock, ghostTotal, type GhostKind, type GhostTrack } from '../../lib/indoor/ghosts'
import type { WorkoutResult } from './use-erg-workout'
import type { RideRecord } from '../../lib/indoor/recorder'
import type { SaveStatus, TokenGetter } from '../../lib/indoor/ride-sync'
import { sensorRecording } from '../../lib/indoor/ride-sync'
import { FtpPrompt } from './FtpPrompt'
import { StravaButton } from './StravaButton'

export interface DoneActions {
  status: SaveStatus | null
  loggedIn: boolean
  /** The heart-rate opt-in (E1), null while unknown */
  saveHr: boolean | null
  onSaveHr(v: boolean): void
  onLogin(): void
  onDelete(): void
  getToken: TokenGetter
  /** Why the last Delete didn't go through; Delete stays as the retry */
  deleteError: 'offline' | 'failed' | null
  onClose(): void
  /** The workout ridden in this ride */
  workout?: WorkoutResult | null
}

/** Ghost comparisons need a real stretch of road: under this, "0:03 faster" says nothing */
const MIN_COMPARE_M = 1000

/** Always h:mm:ss, so "0:00:15" never reads as 15 minutes */
function hms(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/**
 * "Ride done" (UX §5): moving time, distance and climbing; vs each ghost and the per-climb
 * table (full climbs only, times at the climb's own distances, "–" for partial ones); Download
 * FIT (accent, at once); the save status; the heart-rate opt-in (logged in, off by default);
 * Delete ride with an inline confirm
 */
export function DoneSheet({ ride, points, ghosts, a, previousMode }: { ride: RideRecord; points: ElevationPoint[]; ghosts: GhostTrack[]; a: DoneActions; previousMode: 'last' | 'best' }) {
  const { t, i18n } = useTranslation()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [askDelete, setAskDelete] = useState(false)
  useEffect(() => { titleRef.current?.focus() }, [])
  const s = ride.samples
  const first = s[0]
  const last = s[s.length - 1]
  const distKm = ((last.dist - first.dist) / 1000).toFixed(1)
  // The same climbs and col names as the climb cards (numbered like them)
  const { climbs, names } = useRouteClimbs(points)
  const gain = useMemo(() => Math.round(totalGain(points.filter((p) => p.distance >= first.dist && p.distance <= last.dist).map((p) => p.elevation))), [points, first.dist, last.dist])
  const byKind = (k: GhostKind) => ghosts.find((g) => g.kind === k) ?? null
  const kinds = (['previous', 'estimated'] as GhostKind[]).filter((k) => byKind(k))
  const rows = useMemo(() => climbTable(s, climbs, { previous: ghosts.find((g) => g.kind === 'previous') ?? null, estimated: ghosts.find((g) => g.kind === 'estimated') ?? null }), [s, climbs, ghosts])
  const label = (k: GhostKind) => (k === 'previous' ? t(previousMode === 'best' ? 'indoor.bestRide' : 'indoor.lastRide') : t('indoor.estimatedYou'))
  const compare = last.dist - first.dist >= MIN_COMPARE_M
  const previous = compare && ride.difficulty >= 1 && !ride.erg && !a.workout ? ghostTotal(s, byKind('previous')) : null
  const improved = previous && previous.stopsAtM === null && previous.diff !== null && previous.diff >= 1
    ? previous.diff : null
  const moving = last.mt - first.mt
  const milestone = [100, 75, 50, 25, 10, 5].find(km => last.dist - first.dist >= km * 1000)
  const highlight = a.workout?.review.completed ? t('indoor.trained', { name: a.workout.name })
    : improved ? t('indoor.improved', { time: clock(improved), km: distKm })
    : milestone ? t('indoor.distanceMark', { km: milestone })
    : moving >= 1200 ? t('indoor.timeMark', { minutes: Math.floor(moving / 60) }) : null
  const fmt = (x: number, d = 1) => x.toLocaleString(i18n.language, { minimumFractionDigits: d, maximumFractionDigits: d })
  const shortLabel = (k: GhostKind) => (k === 'previous' ? t('indoor.previousRide') : t('indoor.estimatedYou'))
  /** Ghost minus me, in words: "0:42 faster" (me), "Level" within 1 s */
  const diff = (d: number | null) => {
    if (d === null) return '–'
    if (Math.abs(d) < 1) return t('indoor.level')
    return t(d > 0 ? 'indoor.faster' : 'indoor.slower', { t: clock(Math.abs(d)) })
  }
  const buildFit = () => writeActivityFit(s, climbs, ride.marks)
  const download = () => {
    const bytes = buildFit()
    const url = URL.createObjectURL(new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'application/vnd.ant.fit' }))
    const el = document.createElement('a')
    el.href = url
    el.download = `rideplanner-indoor-${new Date(ride.startedAt).toISOString().slice(0, 10)}.fit`
    document.body.appendChild(el)
    el.click()
    el.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const next = useMemo(() => {
    const journey = ride.coach && readJourney(ride.coach.owner)
    if (!journey) return null
    const today = localDate(new Date(ride.startedAt))
    return chapter(credit(journey, [summarizeRide(ride)], today), today)
  }, [ride])
  const [reminder, setReminder] = useState('')
  const calendar = () => {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
    const lines = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//RidePlanner//Ride//EN', 'BEGIN:VEVENT',
      'UID:' + crypto.randomUUID() + '@rideplanner.app', 'DTSTAMP:' + stamp,
      'DTSTART;VALUE=DATE:' + reminder.replaceAll('-', ''), 'SUMMARY:RidePlanner Ride',
      'URL:' + window.location.origin + '/ride/', 'END:VEVENT', 'END:VCALENDAR', '',
    ]
    const a = document.createElement('a')
    a.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(lines.join('\r\n'))
    a.download = 'rideplanner.ics'
    a.click()
  }
  const km = (m: number) => (m / 1000).toFixed(1)
  return (
    <div className="absolute inset-0 z-10 sm:grid sm:place-items-center sm:bg-scrim/50 sm:p-6">
      <section role="dialog" aria-modal="true" aria-labelledby="indoor-done-title" data-testid="indoor-done" className="relative flex flex-col h-full w-full bg-bg-main text-text-main sm:h-auto sm:max-h-[90vh] sm:w-[560px] sm:rounded-2xl sm:shadow-2xl overflow-hidden">
        <header className="flex items-center justify-between gap-2 px-4 pt-[calc(env(safe-area-inset-top,0px)+0.75rem)] pb-2">
          <h2 id="indoor-done-title" ref={titleRef} tabIndex={-1} className="font-display text-[22px] font-semibold outline-none">{t('indoor.summaryTitle')}</h2>
          <button type="button" onClick={a.onClose} aria-label={t('world3d.close')} title={t('world3d.close')} className="w-11 h-11 grid place-items-center rounded-lg hover:bg-bg-sunken focus-visible:outline-2 focus-visible:outline-accent">
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-4 pb-4 flex flex-col gap-4">
          {!a.workout && !ride.coach?.race && !ride.coach?.workout && <FtpPrompt key={ride.id} ride={ride} />}
          {highlight && <div className="flex items-center gap-3 rounded-xl bg-accent-soft p-3" data-testid="ride-highlight">
            <Trophy className="shrink-0 text-accent" size={24} aria-hidden="true" />
            <div>
              <p className="font-semibold">{highlight}</p>
              {improved && <p className="text-sm tabular-nums">
                {label('previous')} · {hms(moving + improved)} → {hms(moving)}
              </p>}
            </div>
          </div>}
          <p className="font-display text-[20px] font-semibold tabular-nums" data-testid="indoor-done-totals">
            {hms(last.mt - first.mt)} · {distKm} km · {gain.toLocaleString(i18n.language)} m
          </p>

          {a.workout && (
            <p className="text-[15px] font-semibold" data-testid="indoor-done-workout">{t('indoor.wkDone', { name: a.workout.name, done: a.workout.completed, total: a.workout.total })}
              {a.workout.inTargetPct !== null && <span className="block text-sm text-text-muted">{t('indoor.wkInTarget', { percent: a.workout.inTargetPct })}</span>}
            </p>
          )}

          {a.workout && (
            <aside className="rounded-xl border border-border bg-bg-card p-3 text-sm" data-testid="coach-review">
              <h3 className="font-semibold text-accent">{t('indoor.coachTitle')}</h3>
              <p>{t(`indoor.coachReview.${a.workout.review.verdict}`)}</p>
            </aside>
          )}

          {ride.coach && a.loggedIn && <details className="rounded-xl bg-bg-sunken p-3 text-sm">
            <summary className="cursor-pointer font-semibold">
              {next?.complete ? t('rideApp.journey.complete') : t('indoor.nextRide')}
              {next && ' · ' + next.finished + '/' + next.weeks}
            </summary>
            <label className="mt-2 block">{t('indoor.reminder')}
              <input className="ml-2 min-h-11" type="date" min={localDate()} value={reminder}
                onChange={event => setReminder(event.target.value)} />
            </label>
            <button type="button" className="min-h-11 font-semibold text-accent disabled:opacity-50"
              disabled={reminder < localDate()} onClick={calendar}>{t('indoor.addCalendar')}</button>
          </details>}
          {kinds.length > 0 && compare && (
            <div className="flex flex-col gap-1" data-testid="indoor-done-vs">
              {kinds.map((k) => {
                const tot = ghostTotal(s, byKind(k))
                return (
                  <div key={k} className="flex flex-col">
                    <p className="flex justify-between gap-3 text-[15px]">
                      <span>{t('indoor.vs', { label: label(k) })}</span>
                      <b className="tabular-nums" data-testid={`indoor-vs-${k}`}>{diff(tot.diff)}</b>
                    </p>
                    {tot.stopsAtM !== null && <p className="text-[13px] text-text-muted">{t('indoor.partial', { label: shortLabel(k), km: km(tot.stopsAtM) })}</p>}
                  </div>
                )
              })}
            </div>
          )}

          {rows.length > 0 && (
            <table className="w-full text-[14px] tabular-nums" data-testid="indoor-climbs">
              <thead>
                <tr className="text-left text-text-muted">
                  <th className="font-semibold py-1 pr-3">{t('indoor.climbs')}</th>
                  <th className="font-semibold py-1 pr-3">{t('indoor.you')}</th>
                  {kinds.map((k) => <th key={k} className="font-semibold py-1 pr-3">{shortLabel(k)}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const n = climbs.indexOf(r.climb) + 1
                  return (
                  <tr key={r.climb.startDist} className="border-t border-border">
                    <td className="py-1.5 pr-3">
                      <div className="font-semibold">{names.get(r.climb.peakIdx)?.name ?? t('indoor.climbN', { n })}</div>
                      <div className="text-[12px] text-text-muted">{t('indoor.climbMeta', { from: fmt(r.climb.startDist / 1000), to: fmt(r.climb.endDist / 1000), pct: fmt(r.climb.avgGrad) })}</div>
                    </td>
                    <td className="py-1.5 pr-3">{r.mine === null ? '–' : clock(r.mine)}</td>
                    {kinds.map((k) => {
                      const g = r.ghosts[k]
                      return <td key={k} className="py-1.5 pr-3">{r.mine === null || g === null ? '–' : diff(g - r.mine)}</td>
                    })}
                  </tr>
                  )
                })}
              </tbody>
            </table>
          )}
          {rows.some((r) => r.mine === null) && <p className="-mt-2 text-[13px] text-text-muted" data-testid="indoor-not-covered">{t('indoor.notCovered')}</p>}

          <div className="flex flex-col items-start gap-1">
            <button type="button" onClick={download} className="min-h-14 px-5 rounded-xl bg-accent text-accent-foreground text-[16px] font-semibold hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">{t('indoor.downloadFit')}</button>
            <p className="text-[14px] text-text-muted">{t('indoor.fitHint')}</p>
          </div>
          <div>
            <span className="text-[15px]" data-testid="indoor-save-status" role="status">
              {a.status === null ? '' : a.status === 'saved' ? <>{t('indoor.saved')} ✓</> : t(`indoor.${a.status}`)}
              {a.status === 'loginKeep' && (
                <> <button type="button" onClick={a.onLogin} className="font-semibold text-accent underline underline-offset-4 min-h-11 focus-visible:outline-2 focus-visible:outline-accent">{t('auth.login')}</button></>
              )}
            </span>
          </div>
          {a.loggedIn && a.status === 'saved' && moving > 0 &&
            sensorRecording(ride) && <StravaButton key={ride.id} getToken={a.getToken} rideId={ride.id} />}

          {a.loggedIn && a.saveHr !== null && (
            <div className="flex flex-col gap-1">
              <button type="button" role="switch" aria-checked={a.saveHr} onClick={() => a.onSaveHr(!a.saveHr)} className="flex items-center justify-between gap-3 min-h-11 text-left focus-visible:outline-2 focus-visible:outline-accent" data-testid="indoor-hr-optin">
                <span className="text-[15px] font-semibold">{t('indoor.hrOptIn')}</span>
                <span aria-hidden="true" className={`shrink-0 w-11 h-6 rounded-full p-0.5 transition-colors ${a.saveHr ? 'bg-accent' : 'bg-border-strong'}`}>
                  <span className={`block w-5 h-5 rounded-full bg-white transition-transform ${a.saveHr ? 'translate-x-5' : ''}`} />
                </span>
              </button>
              <p className="text-[13px] text-text-muted">{t('indoor.hrOptInHint')}</p>
            </div>
          )}

          {a.deleteError && <p role="alert" className="text-[15px]" data-testid="indoor-delete-error">{t(a.deleteError === 'offline' ? 'indoor.deleteOffline' : 'indoor.deleteFailed')}</p>}
          {askDelete ? (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border-strong bg-bg-card p-3" data-testid="indoor-delete-confirm">
              <p className="w-full text-[15px]">{t('indoor.deleteConfirm')}</p>
              <button type="button" onClick={a.onDelete} className="min-h-11 px-4 rounded-xl bg-danger text-white text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger">{t('indoor.deleteRide')}</button>
              <button type="button" onClick={() => setAskDelete(false)} className="min-h-11 px-4 rounded-xl border border-border-strong text-[15px] font-semibold hover:bg-bg-sunken focus-visible:outline-2 focus-visible:outline-accent">{t('save.cancel')}</button>
            </div>
          ) : (
            <button type="button" onClick={() => setAskDelete(true)} className="self-start min-h-11 px-1 text-[15px] font-semibold text-danger underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-accent">{t('indoor.deleteRide')}</button>
          )}
        </div>
      </section>
    </div>
  )
}

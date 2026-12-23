import { useState } from 'react'
import { ChevronLeft, ChevronRight, Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { localDate } from '../../lib/indoor/workout'
import { moveSession, planWeek, type PlanDay, type TrainingWeek, type TrainingPlan } from '../../lib/indoor/weekly-plan'
import { rideWorkout, SESSIONS } from '../../lib/indoor/ride-workouts'
import { type DailyHistory } from '../../lib/indoor/daily-coach'
import { WorkoutProfile } from './WorkoutProfile'
import { OutdoorSession } from './OutdoorSession'

const BTN = 'min-h-11 rounded-xl bg-bg-sunken px-3 text-sm font-medium disabled:opacity-40 aria-pressed:bg-accent-soft aria-pressed:text-accent'

function shift(date: string, n: number) {
  const d = new Date(date + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return localDate(d)
}

export function CoachCalendar({ history, plan, week, save, ftp }: {
  week: TrainingWeek | null
  history: DailyHistory
  plan: TrainingPlan | null
  save(plan: TrainingPlan): Promise<void>
  ftp?: number | null
}) {
  const { t, i18n } = useTranslation()
  const today = localDate(new Date(history.asOf))
  const [selected, select] = useState(today)
  const [month, setMonth] = useState(false)
  const [from, setFrom] = useState<PlanDay | null>(null)
  const [target, setTarget] = useState<PlanDay | null>(null)
  const scheduled = week?.current.session ? week.current : week?.next
  const current = new Date(selected + 'T12:00:00')
  const start = new Date(current)
  if (month) start.setDate(1)
  start.setDate(start.getDate() - (start.getDay() + 6) % 7)
  const title = new Intl.DateTimeFormat(i18n.language, { month: 'long', year: 'numeric' })
  const label = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' })
  const weekday = new Intl.DateTimeFormat(i18n.language, { weekday: 'short' })
  const days = Array.from({ length: month ? 6 : 1 }, (_, index) => {
    const monday = shift(localDate(start), index * 7)
    const date = monday <= today && today <= shift(monday, 6) ? today : monday
    const base: TrainingPlan = plan ?? { goal: 'endurance', minutes: 45, rides: 0, days: [], startsOn: today }
    return planWeek(base, { ...history, asOf: date === today ? history.asOf : new Date(shift(monday, monday < today ? 6 : 0) + 'T23:59:59').getTime() }).days
  }).flat()
  const day = days.find(d => d.date === selected)!
  const rides = history.rides.filter(r => localDate(new Date(r.startedAt)) === selected)
  const session = day.session && selected >= today ? day.session : null
  const name = session ? t('indoor.sessions.' + session) : ''
  const workout = session && rideWorkout(session, name, ftp, selected)
  const status = (d: PlanDay) => d.date === plan?.eventDate ? t('rideApp.hub.event')
    : d.session && d.date >= today ? t('indoor.sessions.' + d.session) : t('rideApp.plan.' + (d.status === 'ride' ? 'missed' : d.status))
  function choose(d: PlanDay, source = from) {
    if (source && plan && moveSession(plan, source, d, today) !== plan) {
      setFrom(source)
      setTarget(d)
    } else {
      select(d.date)
      setTarget(null)
      setFrom(null)
    }
  }
  function change(n: number) {
    const next = new Date(current)
    if (month) next.setMonth(next.getMonth() + n, 1)
    else next.setDate(next.getDate() + n * 7)
    return localDate(next)
  }
  return <section className="mb-4 grid min-w-0 gap-3" data-testid="coach-calendar">
    {scheduled?.session && !from && <button type="button" onClick={() => choose(scheduled)}
      className="min-h-11 rounded-xl bg-accent-soft px-3 text-left text-sm font-semibold text-accent">
      {scheduled.date === today
        ? t('rideApp.plan.scheduled', { session: t('indoor.sessions.' + scheduled.session) })
        : t('rideApp.plan.next', { day: weekday.format(scheduled.day), session: t('indoor.sessions.' + scheduled.session) })}
    </button>}
    <div className="flex flex-wrap items-center justify-between gap-1">
      <div className="flex items-center gap-1">
        <button type="button" className={BTN} aria-label={t('rideApp.hub.prev')} disabled={localDate(start) <= shift(today, -82)}
          onClick={() => select(change(-1))}><ChevronLeft size={16} /></button>
        <button type="button" className="min-h-11 text-sm font-bold capitalize" onClick={() => select(today)}>{title.format(current)}</button>
        <button type="button" className={BTN} aria-label={t('rideApp.hub.next')} disabled={selected >= shift(today, 330)}
          onClick={() => select(change(1))}><ChevronRight size={16} /></button>
      </div>
      <div className="flex gap-1">
        <button type="button" className={BTN} aria-pressed={!month} onClick={() => setMonth(false)}>{t('rideApp.hub.week')}</button>
        <button type="button" className={BTN} aria-pressed={month} onClick={() => setMonth(true)}>{t('rideApp.hub.month')}</button>
      </div>
    </div>
    <div className="grid grid-cols-7 gap-1">
      {days.slice(0, 7).map(d => <span className="text-center text-xs text-text-muted" key={d.date}>{weekday.format(d.day)}</span>)}
      {days.map(d => {
        const done = history.rides.some(r => localDate(new Date(r.startedAt)) === d.date)
        const planned = d.date >= today && d.session
        return <button type="button" key={d.date} data-date={d.date} disabled={d.date < shift(today, -89) || d.date > shift(today, 365)}
          aria-label={label.format(d.day) + ' · ' + status(d)} aria-current={d.date === today ? 'date' : undefined}
          aria-pressed={d.date === selected} draggable={!!planned}
          onClick={() => choose(d)}
          onDragStart={e => { e.dataTransfer.setData('text/plain', d.date); setTarget(null); setFrom(d) }}
          onDragOver={e => e.preventDefault()} onDrop={e => {
            e.preventDefault()
            const source = days.find(x => x.date === e.dataTransfer.getData('text/plain'))
            if (source?.session) choose(d, source)
          }}
          className="flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-lg border border-transparent bg-bg-sunken text-sm disabled:opacity-30 aria-[current=date]:text-accent aria-pressed:border-accent aria-pressed:bg-accent-soft">
          {d.day.getDate()}
          {done ? <Check className="text-accent" size={14} /> : <span className={'h-1.5 w-3 rounded-full ' +
            (d.date === plan?.eventDate ? 'bg-amber-400' : planned ? 'bg-sky-400' : 'bg-border')} />}
        </button>
      })}
    </div>
    <div className="flex flex-wrap items-center gap-3 text-xs text-text-muted">
      <span className="flex items-center gap-1"><span className="h-1.5 w-3 rounded-full bg-sky-400" />{t('rideApp.hub.upcoming')}</span>
      <span className="flex items-center gap-1"><Check size={14} className="text-accent" />{t('rideApp.plan.done')}</span>
    </div>
    {from && <div className="rounded-xl bg-accent-soft p-3 text-sm">
      {target ? <><p>{status(from)} · {label.format(from.day)} → {label.format(target.day)} · {status(target)}</p>
        <button type="button" className="mr-3 min-h-11 font-bold text-accent" onClick={async () => {
          if (plan) await save(moveSession(plan, from, target, today))
          setFrom(null)
          setTarget(null)
          select(target.date)
        }}>{t('rideApp.hub.confirm')}</button></> : <p>{t('rideApp.hub.destination')}</p>}
      <button type="button" className={BTN} onClick={() => { setFrom(null); setTarget(null) }}>{t('rideApp.plan.cancel')}</button>
    </div>}
    <div className="space-y-2 border-b border-border pb-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <strong>{label.format(day.day)} · {status(day)}</strong>
        {session && !from && <button type="button" className={BTN} onClick={() => setFrom(day)}>{t('rideApp.hub.move')}</button>}
      </div>
      {rides.map(ride => <a key={ride.clientId} href="#/progress/activities" className="block py-1 text-sky-300">
        {ride.remote?.title ?? t('rideApp.history.' + (ride.outdoorLoad === undefined ? 'indoor' : 'outdoor'))} · {Math.round(ride.movingS / 60)} min · {(ride.distanceM / 1000).toFixed(1)} km
      </a>)}
      {session && <><WorkoutProfile steps={workout?.steps ?? SESSIONS[session].steps} className="h-14" />
        <p>{SESSIONS[session].minutes} min · {SESSIONS[session].peak}% FTP</p>
        {workout && <OutdoorSession workout={workout} />}</>}
      {plan?.eventDate && <p className="text-amber-300">{t('rideApp.hub.event')} · {plan.eventDate} · {t('rideApp.hub.taper')}</p>}
    </div>
  </section>
}

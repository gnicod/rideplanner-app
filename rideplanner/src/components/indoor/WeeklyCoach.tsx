import { BUTTON_COMPACT as BTN, FIELD } from '../ui/styles'
import { useEffect, useState } from 'react'
import { CalendarDays, Check, ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { DailyHistory } from '../../lib/indoor/daily-coach'
import type { WorkoutPick } from '../../lib/indoor/erg-selection'
import type { IntervalsData } from '../../lib/indoor/intervals'
import { readPlan, savePlan, type SavedPlan } from '../../lib/indoor/plan-sync'
import type { TokenGetter } from '../../lib/indoor/ride-sync'
import { DURATIONS, GOALS, goalWeeks, planWeek, type Duration, type TrainingPlan, type TrainingWeek } from '../../lib/indoor/weekly-plan'
import { SESSIONS } from '../../lib/indoor/ride-workouts'
import { localDate } from '../../lib/indoor/workout'
import { useRideFtp } from '../../hooks/use-ride-ftp'
import { CoachCalendar } from './CoachCalendar'
import { RidePlan } from './RidePlan'

const LINK = 'min-h-11 text-sm font-semibold text-accent underline underline-offset-4'
const SELECT = FIELD + ' mt-1'

type Save = (plan: TrainingPlan | null) => Promise<void>

function PlanEditor({ initial, history, save, cancel }: {
  initial: TrainingPlan | null
  history: DailyHistory
  save: Save
  cancel(): void
}) {
  const { t, i18n } = useTranslation()
  const date = localDate(new Date(history.asOf))
  const [draft, setDraft] = useState<TrainingPlan>(initial ?? {
    goal: 'endurance', minutes: 45, rides: 3, days: [1, 3, 5, 6], startsOn: date,
  })
  const label = new Intl.DateTimeFormat(i18n.language, { weekday: 'short' })
  const full = new Intl.DateTimeFormat(i18n.language, { weekday: 'long' })
  const preview = planWeek(draft, history)
  const valid = draft.days.length >= draft.rides
  return (
    <form className="grid gap-3 text-sm" data-testid="weekly-editor" onSubmit={event => {
      event.preventDefault()
      if (valid) void save(draft)
    }}>
      <fieldset className="grid min-w-0 gap-2">
        <legend className="mb-2 font-semibold">{t('rideApp.plan.goal')}</legend>
        {GOALS.map(goal => (
          <label key={goal} className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3 has-checked:border-accent has-checked:bg-accent-soft">
            <input type="radio" name="goal" className="mt-1 size-4 shrink-0 accent-accent" value={goal}
              checked={draft.goal === goal} onChange={() => setDraft({ ...draft, goal })} />
            <span>
              <strong className="block font-semibold">{t('rideApp.plan.' + goal)}</strong>
              <span className="mt-1 block leading-snug text-text-muted">{t('rideApp.plan.help.' + goal)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <label>{t('rideApp.plan.rides')}
          <select className={SELECT} value={draft.rides}
            onChange={event => setDraft({ ...draft, rides: Number(event.target.value) })}>
            {[1, 2, 3, 4, 5, 6].map(n => <option key={n}>{n}</option>)}
          </select>
        </label>
        <label>{t('rideApp.plan.duration')}
          <select className={SELECT} value={draft.minutes}
            onChange={event => setDraft({ ...draft, minutes: Number(event.target.value) as Duration })}>
            {DURATIONS.map(m => <option key={m} value={m}>{m} min</option>)}
          </select>
        </label>
      </div>
      <label>{t('rideApp.hub.event')}
        <input type="date" min={date} className={SELECT} value={draft.eventDate ?? ''}
          onChange={event => setDraft({ ...draft, eventDate: event.target.value || undefined })} />
        <span className="text-xs text-text-muted">{t('rideApp.hub.taper')}</span>
      </label>
      <fieldset className="min-w-0">
        <legend>{t('rideApp.plan.days')}</legend>
        <div className="mt-1 grid grid-cols-7 gap-1">
          {preview.days.map(({ day, date }, index) => {
            const on = draft.days.includes(index)
            return <button type="button" className="min-h-11 rounded-lg bg-bg-card text-xs font-medium aria-pressed:bg-accent aria-pressed:text-accent-foreground"
              key={date} aria-label={full.format(day)} aria-pressed={on}
              onClick={() => setDraft({ ...draft, days: on ? draft.days.filter(i => i !== index) : [...draft.days, index].sort() })}>
              {label.format(day).replace('.', '')}
            </button>
          })}
        </div>
      </fieldset>
      <fieldset className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3">
        <legend className="mb-1 font-medium">{t('rideApp.plan.dailyTime')}</legend>
        {preview.days.map(({ day }, index) => draft.days.includes(index) && (
          <label key={index} className="min-w-0 capitalize">{full.format(day)}
            <select className={SELECT} data-testid={'plan-minutes-' + index} value={draft.dayMinutes?.[index] ?? 0}
              onChange={event => {
                const dayMinutes = draft.dayMinutes?.slice() ?? Array<Duration | 0>(7).fill(0)
                dayMinutes[index] = Number(event.target.value) as Duration | 0
                setDraft({ ...draft, dayMinutes })
              }}>
              <option value={0}>{t('rideApp.plan.usual')} · {draft.minutes} min</option>
              {DURATIONS.map(m => <option key={m} value={m}>{m} min</option>)}
            </select>
          </label>
        ))}
      </fieldset>
      <p className="text-xs text-text-muted" role="status">{t(valid ? 'rideApp.plan.flex' : 'rideApp.plan.invalid')}</p>
      {valid && <Agenda week={preview} />}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="min-h-11 flex-1 rounded-xl bg-accent px-3 font-semibold text-accent-foreground disabled:opacity-50"
          disabled={!valid}>{t('rideApp.plan.save')}</button>
        <button type="button" className={BTN} onClick={cancel}>{t('rideApp.plan.cancel')}</button>
      </div>
    </form>
  )
}

function GoalProgress({ plan, history, calendar }: { plan: TrainingPlan; history: DailyHistory; calendar?: boolean }) {
  const { t } = useTranslation()
  const weeks = goalWeeks(plan, history, calendar ? 11 : 1)
  const done = weeks.at(-1) ?? 0
  const met = weeks.filter(n => n >= plan.rides).length
  return <div className="pb-2" data-testid="goal-progress">
    <div className="flex gap-1" aria-hidden="true">
      {Array.from({ length: plan.rides }, (_, i) =>
        <span key={i} className={'h-1.5 flex-1 rounded-full ' + (i < done ? 'bg-accent' : 'bg-border-strong')} />)}
    </div>
    {calendar && weeks.length > 1 ? <div className="mt-3">
      <p className="text-xs">{t('rideApp.hub.consistency', { met, total: weeks.length, target: plan.rides })}</p>
      <ol className="mt-2 flex gap-1">
        {weeks.map((n, i) => <li key={i} className={'flex-1 rounded-md py-1 text-center text-xs tabular-nums ' +
          (n >= plan.rides ? 'bg-accent-soft font-bold text-accent' : 'bg-bg-card text-text-muted')}>{n}</li>)}
      </ol>
    </div> : weeks.at(-2) != null && weeks[0] >= plan.rides &&
      <p className="mt-2 text-xs font-medium">{t(done >= plan.rides ? 'rideApp.hub.twice' : 'rideApp.hub.lastWeek')}</p>}
    <p className="mt-2 text-xs text-text-muted">{t('rideApp.hub.credit')}</p>
  </div>
}

function Agenda({ week }: { week: TrainingWeek }) {
  const { t, i18n } = useTranslation()
  const label = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', day: 'numeric' })
  return (
    <div className="text-sm" data-testid="plan-agenda">
      <ol className="divide-y divide-border">
        {week.days.map(d => (
          <li key={d.date} aria-current={d === week.current ? 'date' : undefined}
            className="flex items-center gap-2 py-2 text-text-muted aria-[current=date]:font-semibold aria-[current=date]:text-accent">
            <time className="w-16 shrink-0" dateTime={d.date}>{label.format(d.day)}</time>
            <span className="min-w-0 flex-1">
              {d.session ? t('indoor.sessions.' + d.session) : t('rideApp.plan.' + d.status)}
              {d.movedFrom && <span className="block text-xs">{t('rideApp.plan.moved', { day: label.format(d.movedFrom) })}</span>}
            </span>
            {d.status === 'done' && <Check size={16} aria-hidden="true" />}
            {d.session && <span className="text-xs tabular-nums">{SESSIONS[d.session].minutes} min</span>}
          </li>
        ))}
      </ol>
      {week.shortfall > 0 && <p className="mt-2 text-xs">{t('rideApp.plan.shortfall', { n: week.shortfall })}</p>}
      <p className="mt-2 text-xs text-text-muted">{t('rideApp.plan.credit')}</p>
    </div>
  )
}

interface Props {
  focus?: import('../../lib/indoor/journeys').JourneyFocus
  calendar?: boolean
  scenicHref?: string
  owner: string
  getToken: TokenGetter
  history?: DailyHistory
  direct: IntervalsData
  onPick(pick: WorkoutPick): void
}

// Only the unlinked Ride path mounts this component. A queued workout goes
// directly to Get ready and never gets replaced by a newly computed plan.
export function WeeklyCoach({ focus, calendar, scenicHref, owner, history, direct, getToken, onPick }: Props) {
  const { t, i18n } = useTranslation()
  const ftp = useRideFtp(owner)
  const [saved, setSaved] = useState<SavedPlan | null>()
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [dismissed, dismiss] = useState(false)
  const [override, setOverride] = useState(false)
  const [tries, setTries] = useState(0)

  useEffect(() => {
    let live = true
    void readPlan(owner, getToken, ftp, direct, history).then(result => {
      if (live) setSaved(result)
    })
    return () => { live = false }
  }, [owner, getToken, ftp, direct, history, tries])

  const save: Save = async plan => {
    if (busy) return
    setBusy(true)
    setFailed(false)
    const ok = await savePlan(getToken, plan)
    setBusy(false)
    if (!ok) return setFailed(true)
    setSaved({ plan, history })
    setEditing(false)
    setOverride(false)
  }

  if (saved === undefined) return <p role="status" data-workout-pending>{t('indoor.wkLoading')}</p>
  const plan = saved?.plan
  const source = history ?? saved?.history
  const week = plan && source ? planWeek(plan, source) : null
  const suggestion = week?.suggestion
  const today = week?.current
  const next = week?.next
  const label = new Intl.DateTimeFormat(i18n.language, { weekday: 'long' })
  const blocked = today && !today.session && today.status !== 'rest'
  const skip = today?.status === 'skipped'
  return <>
    {saved === null && <div className="text-sm" role="alert">
      {t('rideApp.plan.offline')}{' '}
      <button type="button" className={LINK} onClick={() => setTries(n => n + 1)}>{t('indoor.wkRetryBtn')}</button>
    </div>}
    {scenicHref && plan && week && <a className="order-last flex min-h-11 items-center justify-between border-t border-border text-sm text-text-muted" href="#/coach">
      <span>{t('rideApp.plan.' + plan.goal)}</span>
      <span>{t('rideApp.plan.progress', { n: week.done, total: plan.rides })} ›</span>
    </a>}
    {saved && history && calendar && <fieldset className="min-w-0" disabled={busy} data-testid="weekly-plan">
      {!editing && <CoachCalendar week={week} history={history} plan={plan ?? null} ftp={ftp} save={save} />}
      {editing ? <div className="rounded-xl bg-bg-sunken p-3">
        <PlanEditor initial={plan ?? null} history={history} save={save}
          cancel={() => { setEditing(false); setFailed(false) }} />
      </div> : plan && week && today ? (
        <div className="rounded-xl bg-bg-sunken px-3 text-sm">
          <details className="group">
            <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2">
              <CalendarDays size={18} aria-hidden="true" />
              <span className="min-w-0 flex-1 font-semibold">{t('rideApp.plan.' + plan.goal)}</span>
              <span className="tabular-nums">{t('rideApp.plan.progress', { n: week.done, total: plan.rides })}</span>
              <ChevronDown size={16} aria-hidden="true" className="group-open:rotate-180" />
            </summary>
            <Agenda week={week} />
            <div className="mt-1 flex flex-wrap justify-between gap-2">
              <button type="button" className={LINK} onClick={() => setEditing(true)}>{t('rideApp.plan.edit')}</button>
              <button type="button" className="min-h-11 text-text-muted underline" onClick={() => void save(null)}>{t('rideApp.plan.stop')}</button>
            </div>
          </details>
          <GoalProgress plan={plan} history={history} calendar={calendar} />
          {suggestion && !dismissed && <div className="mb-2 rounded-lg bg-accent-soft p-3" data-testid="move-proposal">
            <p>{t('rideApp.hub.reschedule', {
              session: t('indoor.sessions.' + suggestion.session), day: label.format(suggestion.day),
            })}</p>
            <div className="flex flex-wrap gap-3">
              <button type="button" className={LINK} onClick={() => void save(suggestion.plan)}>{t('rideApp.hub.accept')}</button>
              <button type="button" className={BTN} onClick={() => dismiss(true)}>{t('rideApp.hub.keep')}</button>
            </div>
          </div>}
          {week.moved > 0 && <p className="pb-2 text-xs text-text-muted">{t('rideApp.plan.shifted')}</p>}
          {(today.session || skip) && <button type="button" className={LINK} onClick={() =>
            void save({ ...plan, skipDate: skip ? undefined : today.date })}>
            {t(skip ? 'rideApp.plan.undo' : 'rideApp.plan.skip')}
          </button>}
        </div>
      ) : <button type="button" className={LINK + ' flex items-center gap-2'} onClick={() => setEditing(true)}>
        <CalendarDays size={17} aria-hidden="true" />{t('rideApp.plan.create')}
      </button>}
      {failed && <p role="alert" className="mt-2 text-sm">{t('rideApp.plan.failed')}</p>}
    </fieldset>}
    {!editing && !calendar && (blocked && !override && direct.readiness?.verdict !== 'rest' ? (
      <div className="text-sm" role="status" data-testid="plan-off">
        <p>{t(week && plan && week.done >= plan.rides ? 'rideApp.plan.reached'
          : today.status === 'done' ? 'rideApp.plan.doneToday' : 'rideApp.plan.offDay')}</p>
        {next?.session && <p className="mt-1 text-text-muted">{t('rideApp.plan.next', {
          day: label.format(next.day), session: t('indoor.sessions.' + next.session),
        })}</p>}
        <button type="button" className={LINK} onClick={() => setOverride(true)}>{t('rideApp.plan.anyway')}</button>
      </div>
    ) : <RidePlan focus={saved && !plan ? focus : undefined} scenicHref={scenicHref} key={JSON.stringify(plan)} owner={owner} history={source} scheduled={today?.session} goal={plan?.goal} showAnother={override}
      readiness={direct.readiness} load={direct.load} onPick={onPick} />)}
  </>
}

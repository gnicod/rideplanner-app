import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowRight, Bike, CalendarDays, ChevronDown, ChevronRight, Clock3, Flag, Trophy, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRaceHistory } from '../components/race-mode/use-race-seed'
import { useAuth } from '../hooks/use-auth'
import { currentOwner, subscribeOwner } from '../lib/access'
import { raceSeed } from '../lib/race/rating'
import { standings } from '../lib/race/stage'
import { useRaceUser } from './ride-races'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, H2, HINT } from './ride-ui'
import { canRide, enter, newSeason, sendTeam, teamTable, type Season } from './season'
import { seasonFixtures, rounds, type Fixture } from './season-calendar'
import { seasonCourse, seasonRoute } from './season-course'
import { readSeason, storeSeason, type SeasonSave } from './season-save'
import { seasonWords } from './season-words'
import { navigate } from './use-hash-route'
import { STAGE_RACE_DURATIONS } from './world-stage-races'

type Words = ReturnType<typeof seasonWords>
const action = 'inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-accent hover:underline'
const cover = (f: Fixture) => '/ride/thumbs/' + (f.total === 21 ? 'season-' + f.slug + '-' + f.stage : 'world-' + f.cover) + '.webp'
const stageName = (f: Fixture, w: Words) => f.total === 1 ? w[f.terrain] : w.stage + ' ' + f.stage + ' / ' + f.total
const place = (rank: number) => rank ? '#' + rank : '—'

function Profile({ profile }: { profile: [number, number][] }) {
  const values = profile.map(p => p[1])
  const low = Math.min(...values)
  const span = Math.max(50, Math.max(...values) - low)
  const length = profile.at(-1)![0] || 1
  const path = profile.map(([d, e], i) => (i ? 'L' : 'M') + (d * 184 / length).toFixed(1) + ' ' + (36 - (e - low) * 32 / span).toFixed(1)).join('')
  return <svg viewBox="0 0 184 40" className="w-32 text-accent sm:w-44" aria-hidden="true">
    <path d={path + 'V40H0Z'} fill="currentColor" opacity=".22" />
    <path d={path} stroke="currentColor" strokeWidth="2" fill="none" />
  </svg>
}

function Table({ s, w, end }: { s: Season; w: Words; end: boolean }) {
  const [all, setAll] = useState(false)
  const rows = teamTable(s.scores)
  const i = rows.findIndex(r => !r.team)
  const gap = i ? rows[i - 1].points - rows[i].points : 0
  return <section className={CARD + ' p-4 sm:px-5'} data-testid="season-standings">
    <div className="flex items-center justify-between gap-2">
      <h3 className={H2}>{end ? w.podium : w.table}</h3>
      <Trophy aria-hidden="true" size={18} className="text-text-muted" />
    </div>
    <p className={HINT + ' mt-1'}>{!s.scores.length ? w.noPoints : gap
      ? gap + ' ' + w.pts + ' ' + w.gap + ' ' + rows[i - 1].team?.name
      : w.yourTeam + ' · ' + place(i + 1) + ' · ' + rows[i].points + ' ' + w.pts}</p>
    <ol className="mt-3 space-y-0.5">
      {rows.map(({ team, id, points }, j) => {
        if (!all && !end && j >= 4 && (j >= 5 || i >= 5) && team) return null
        return <li key={id} className={'flex min-h-10 items-center gap-2.5 rounded-lg px-2 text-sm tabular-nums ' + (team ? '' : 'bg-accent-soft font-bold')}>
          <span className="w-5 text-center text-text-muted">{s.scores.length ? j + 1 : '–'}</span>
          <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0 text-accent">
            <path d="M8 3 4 5.5 2 10l3 1.5V21h14v-9.5L22 10l-2-4.5L16 3Q12 8 8 3Z" fill={team?.kit.primary ?? 'currentColor'} stroke="#ffffff55" />
            <path d="M5 11H19V15H5Z" fill={team?.kit.secondary ?? '#171920'} />
          </svg>
          <span className="grow">{team?.name ?? w.yourTeam}</span>
          <span className="font-semibold">{points}</span>
        </li>
      })}
    </ol>
    {!end && <button className={action} aria-expanded={all} onClick={() => setAll(!all)}>
      {all ? w.less : w.all}<ChevronDown size={16} aria-hidden="true" />
    </button>}
    {(all || end) && <p className={HINT}>{w.rule}</p>}
  </section>
}

function Calendar({ s, w, date, jump }: {
  s: Season; w: Words; date: Intl.DateTimeFormat; jump: (i: number) => void
}) {
  const [open, setOpen] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  function expand() {
    setOpen(!open)
    requestAnimationFrame(() => heading.current?.scrollIntoView({ block: 'start' }))
  }
  const [past, setPast] = useState(false)
  const [month, setMonth] = useState<number>()
  const monthDate = new Intl.DateTimeFormat(date.resolvedOptions().locale, { timeZone: 'UTC', month: 'long' })
  const fixtures = seasonFixtures(s)
  const n = s.scores.length
  const first = n + (s.review ? 0 : 1)
  const history = past || first >= fixtures.length
  const list = history ? fixtures.slice(0, n).reverse() : fixtures.slice(first)
  const monthOf = (f: Fixture) => new Date(f.date).getUTCMonth()
  const months = [...new Set(list.map(monthOf))]
  const selected = month ?? months[0]
  const offset = open ? Math.max(0, list.findIndex(f => monthOf(f) === selected)) : 0
  const days = open ? list.slice(offset).filter(f => monthOf(f) === selected) : list.slice(0, 4)
  return <section className={CARD + ' min-w-0 px-4 py-3 sm:px-5'} data-testid="season-calendar">
    <div className="flex flex-wrap items-center justify-between gap-x-4">
      <h3 ref={heading} className={H2 + ' flex min-h-11 scroll-mt-24 items-center gap-2'}>
        <CalendarDays size={18} aria-hidden="true" />{history ? w.history : open ? w.calendar : w.ahead}
      </h3>
      {n > 0 && first < fixtures.length && <button className={action} onClick={() => { setMonth(undefined); setOpen(false); setPast(!past) }}>
        {history ? w.ahead : w.history}
      </button>}
    </div>
    {open && months.length > 1 && <div role="group" aria-label={w.calendar} className="my-2 grid grid-cols-5 gap-1">
      {months.map(m => {
        const monthStart = Date.UTC(2027, m, 1)
        return <button key={m} aria-label={monthDate.format(monthStart)} aria-pressed={selected === m}
          onClick={() => setMonth(m)} data-month={m + 1}
          className="min-h-10 rounded-lg bg-bg-sunken text-sm font-medium text-text-muted hover:text-text-main aria-pressed:bg-accent-soft aria-pressed:text-accent">
          {date.formatToParts(monthStart).find(part => part.type === 'month')?.value}
        </button>
      })}
    </div>}
    <ol className="divide-y divide-border">
      {days.map((f, j) => {
        const i = history ? n - 1 - j - offset : first + j + offset
        const score = s.scores[i]
        const enabled = !score && !s.review && !s.ride
        const detail = stageName(f, w) + (f.road ? ' · ' + f.road : f.total === 1 ? '' : ' · ' + w[f.terrain])
        const content = <>
          <span className="w-14 shrink-0 text-[13px] font-semibold tabular-nums text-text-muted">{date.format(f.date)}</span>
          <img alt="" loading="lazy" src={cover(f)} className="hidden h-12 w-20 shrink-0 rounded-md object-cover sm:block" />
          <span className="min-w-0 grow">
            <span className="block text-[15px] font-semibold leading-tight">{f.name}</span>
            <span className="mt-1 block text-xs text-text-muted">{detail}</span>
          </span>
          {score ? <span className="shrink-0 text-right text-xs text-text-muted">
            <span className="block text-sm font-semibold text-text-main">+{score.points[0]} {w.pts}</span>
            {score.played ? w.place + ' ' + place(score.place) : w.team + ' ' + place(score.teamPlace)}
          </span> : enabled && <ChevronRight className="shrink-0 text-text-muted" size={18} aria-hidden="true" />}
        </>
        const row = 'flex min-h-[72px] w-full items-center gap-2 py-2 text-left sm:gap-4'
        return <li key={i}>{enabled ? <button className={row + ' hover:text-accent'} onClick={() => jump(i)} data-jump={i}
          aria-label={[w.jump, date.format(f.date), f.name, detail].join(' · ')}>{content}</button>
          : <div className={row}>{content}</div>}</li>
      })}
    </ol>
    {list.length > 4 && <button className={action} aria-expanded={open} data-testid="season-more" onClick={expand}>
      {open ? w.less : history ? w.history + ' (' + n + ')' : w.calendar}<ChevronDown size={16} aria-hidden="true" />
    </button>}
  </section>
}

function Simulate({ from, stop, target, w, date, close, confirm }: {
  from: number; stop: number; target?: Fixture; w: Words; date: Intl.DateTimeFormat; close: () => void; confirm: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  const count = stop - from
  return <dialog ref={ref} aria-labelledby="sim-title" onCancel={close}
    className={CARD + ' m-auto w-[min(90%,420px)] p-6 text-text-main backdrop:bg-black/70'}>
    <h3 id="sim-title" className="font-display text-2xl font-bold">{w.send}</h3>
    <p className="my-3 text-sm text-text-muted">{count === 1 ? w.sendOne : w.sendMany + ' ' + count + ' ' + w.days + '.'}</p>
    {target && <p className="text-sm">{w.until} {date.format(target.date)} · {target.name} · {stageName(target, w)}</p>}
    <div className="mt-6 flex flex-wrap justify-end gap-2">
      <button className={BUTTON_SECONDARY} onClick={close}>{w.cancel}</button>
      <button className={BUTTON_PRIMARY} data-testid="simulate" onClick={confirm}>{w.confirm}</button>
    </div>
  </dialog>
}

function SeasonCard({ save, change }: { save: SeasonSave; change: (next: Season) => boolean }) {
  const { t, i18n } = useTranslation()
  const w = seasonWords(i18n.language)
  const { isAuthenticated } = useAuth()
  const profile = useRaceUser(isAuthenticated)
  const history = useRaceHistory(true)
  const { ftpW, learned } = raceSeed(profile.kg, history ?? profile.profileFtpW)
  const user = { name: t('raceMode.you'), ftpW, weightKg: profile.kg, cda: profile.cda }
  const [stop, setStop] = useState<number>()
  const s = save.season
  const fixtures = useMemo(() => seasonFixtures({ compactThrough: s.compactThrough }), [s.compactThrough])
  const n = s.scores.length
  const end = n === fixtures.length && !s.review
  const last = s.scores[n - 1]
  const f = fixtures[end || s.review ? n - 1 : n]
  const date = new Intl.DateTimeFormat(i18n.language, { timeZone: 'UTC', day: 'numeric', month: 'short' })
  const long = new Intl.DateTimeFormat(i18n.language, { timeZone: 'UTC', day: 'numeric', weekday: 'short', month: 'long' })
  const preview = useMemo(() => {
    if (end || s.review) return
    const course = seasonCourse(f, s.minutes, profile.kg, ftpW, s.ride)
    return { course, ...seasonRoute(course) }
  }, [end, f, ftpW, profile.kg, s.minutes, s.review, s.ride])
  const active = s.active[f.slug]
  const overall = active?.done ? standings(active).gc.findIndex(r => r.id === 0) + 1 : 0
  const starts = s.scores.filter(r => r.played)
  const best = Math.min(...starts.filter(r => r.place).map(r => r.place))
  const figures = end ? [
    [w.rides, starts.length], [w.best, Number.isFinite(best) ? place(best) : '—'],
    [w.wins, s.scores.filter(r => r.teamPlace === 1).length],
  ] : s.review ? [
    [last.played ? w.place : w.team, place(last.played ? last.place : last.teamPlace)],
    ...(last.gc ? [[w.overall, place(last.gc)]] : []), [w.yourTeam, '+' + last.points[0] + ' ' + w.pts],
  ] : []
  const status = end ? w.complete : s.review ? (last.played ? w.result : w.simulated) : w.today
  const detail = preview?.course.name.split(' · ').at(-1)
  const table = teamTable(s.scores)
  const rank = table.findIndex(r => !r.team) + 1
  const jump = (target: number) => setStop(target)
  const ride = () => {
    if (s.ride || (preview && change(enter(s, preview.course.id, user, learned)))) navigate({ name: 'seasonStage' })
  }
  return <section data-testid="season" aria-label={w.season}>
    <article className={CARD + ' overflow-hidden'}>
      <div className="relative isolate flex min-h-72 flex-col justify-end overflow-hidden bg-[#10141b] text-white sm:min-h-80">
        <img key={f.cover} alt="" src={cover(f)} className="absolute inset-y-0 right-0 -z-20 h-full w-full object-cover sm:w-3/4 lg:w-[67%]" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[#10141b] via-[#10141b]/70 to-black/45 sm:bg-gradient-to-r sm:from-[#10141b] sm:from-[34%] sm:via-[#10141b]/80 sm:via-[48%] sm:to-transparent" />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-4 text-sm sm:px-7 sm:pt-6">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Flag size={16} aria-hidden="true" className="text-accent" />{w.season} {s.number} · 2027
          </span>
          <span className="text-white/85">{w.event} {f.round + 1} / {rounds.length}</span>
          {n > 0 && <span className="ml-auto flex items-center gap-1.5 rounded-lg bg-black/70 px-3 py-1.5 font-semibold tabular-nums">
            <Trophy size={15} aria-hidden="true" />{place(rank)} · {w.yourTeam}
          </span>}
        </div>
        <div className="mt-auto max-w-[42rem] p-4 pt-12 sm:p-7 sm:pt-12">
          <p className="text-sm font-bold text-accent">{end ? w.podium : status + ' · ' + long.format(f.date)}</p>
          <h2 className="mt-1.5 text-balance font-display text-[34px] font-bold leading-[1.05] tracking-tight sm:text-[46px] lg:text-[54px]">
            {end ? w.complete : f.name}
          </h2>
          {!end && <p className="mt-2 text-sm font-medium text-white/90 sm:text-base">
            {[stageName(f, w), f.total > 1 && w[f.terrain], f.road || detail, !s.review && overall > 0 && w.overall + ' ' + place(overall)].filter(Boolean).join(' · ')}
          </p>}
          {preview && <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Profile profile={preview.profile} />
            <strong className="font-display text-xl tabular-nums">{(preview.route.totalDistance / 1000).toFixed(1)} km · {preview.gain} m D+</strong>
          </div>}
          {!!figures.length && <dl className="mt-4 flex flex-wrap gap-x-7 gap-y-2">
            {figures.map(([label, value]) => <div key={label}>
              <dt className="text-xs text-white/80">{label}</dt>
              <dd className="font-display text-2xl font-bold tabular-nums sm:text-3xl">{value}</dd>
            </div>)}
          </dl>}
        </div>
      </div>
      <div className="flex flex-col gap-3 p-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        {end ? <>
          <span className="font-semibold">{w.yourTeam} · {place(rank)} · {table[rank - 1].points} {w.pts}</span>
          <button data-testid="restart" className={BUTTON_PRIMARY} onClick={() => change({ ...newSeason(Date.now() & 0x7fffffff, s.number + 1), minutes: s.minutes })}>
            {w.restart} <ArrowRight size={18} aria-hidden="true" />
          </button>
        </> : s.review ? <>
          <span className="flex items-center gap-2 text-sm"><Trophy size={18} aria-hidden="true" />{w.winner} · <strong>{last.played && last.place === 1 ? user.name : last.winner}</strong></span>
          <button className={BUTTON_PRIMARY} data-testid="advance" onClick={() => change({ ...s, review: false })}>
            {fixtures[n] ? w.next + ' · ' + date.format(fixtures[n].date) : w.seasonEnd}<ArrowRight size={18} aria-hidden="true" />
          </button>
        </> : <>
          {canRide(s) ? <div className="flex items-center justify-between gap-2 sm:justify-start sm:gap-4">
            <span className="flex items-center gap-2 text-sm text-text-muted"><Clock3 size={16} aria-hidden="true" />{w.time}</span>
            <div className="flex gap-0.5 rounded-control bg-bg-sunken p-1" role="group" aria-label={w.time}>
              {STAGE_RACE_DURATIONS.map(m => <button key={m} className="min-h-10 rounded-lg px-2 text-sm font-semibold text-text-muted hover:text-text-main aria-pressed:bg-bg-card aria-pressed:text-accent sm:px-4"
                onClick={() => change({ ...s, minutes: m })} aria-pressed={s.minutes === m}>{m} min</button>)}
            </div>
          </div> : <p className={HINT}>{s.ride ? s.minutes + ' min' : w.clash}</p>}
          <div className="flex flex-wrap items-stretch gap-2">
            <button className={BUTTON_SECONDARY + ' flex-1 whitespace-nowrap px-3! sm:flex-auto sm:px-5!'} data-testid="delegate"
              onClick={() => s.ride ? change({ ...s, ride: undefined }) : jump(n + 1)}>
              <Users size={18} aria-hidden="true" />{s.ride ? w.release : w.send}
            </button>
            {(canRide(s) || s.ride) && <button className={BUTTON_PRIMARY + ' min-w-28 flex-1 px-2! sm:min-w-40 sm:flex-auto'} data-testid="season-ride" onClick={ride}>
              <Bike size={19} aria-hidden="true" />{s.ride ? w.resume : w.race}
            </button>}
          </div>
        </>}
      </div>
    </article>
    <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1.56fr)_minmax(0,1fr)]">
      <Calendar key={s.number + '-' + n + '-' + s.review} s={s} w={w} date={date} jump={jump} />
      <Table s={s} w={w} end={end} />
    </div>
    <p className={HINT + ' mt-3 flex flex-wrap justify-between gap-2'}>
      <span>{w.advice}</span><span>{w.local}</span>
    </p>
    {stop !== undefined && <Simulate from={n} stop={stop} target={fixtures[stop]} w={w} date={long} close={() => setStop(undefined)} confirm={() => {
      const result = sendTeam(s, stop, user, learned)
      setStop(undefined)
      if (change(stop > n + 1 ? { ...result, review: false } : result)) {
        document.querySelector('[data-testid="ride-scroll"]')?.scrollTo(0, 0)
      }
    }} />}
  </section>
}

function SavedSeason() {
  const { i18n } = useTranslation()
  const [save, setSave] = useState(readSeason)
  useEffect(() => {
    const refresh = (e: StorageEvent) => { if (!e.key || e.key === save?.key) setSave(readSeason()) }
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [save?.key])
  if (!save) return <p role="alert">{seasonWords(i18n.language).blocked}</p>
  return <SeasonCard save={save} change={season => {
    try {
      setSave(storeSeason(save, season))
      return true
    } catch {
      setSave(null)
      return false
    }
  }} />
}

export default function SeasonSection() {
  const owner = useSyncExternalStore(subscribeOwner, currentOwner)
  return <SavedSeason key={owner} />
}

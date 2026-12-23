import { DEVICE } from '../lib/access'
import { TravelBook } from './TravelBook'
import { useState } from 'react'
import { ArrowRight, Check, ChevronDown, Earth, Mountain, Ship } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { OPEN_WORLDS, isCrossing, passes } from '../../packages/terrae-worlds'
import { useAroundJournal } from '../lib/free-ride/around-sync'
import { CIRCUIT, STOPS, destination, nextStop, titleOf, type Journal } from '../lib/free-ride/around-world'
import { LEG_METRES } from '../lib/free-ride/around-distance'
import { hrefFor } from './use-hash-route'
import { registerIndoorStrings } from '../components/indoor/strings'
import { SESSIONS, type RideSession } from '../lib/indoor/ride-workouts'
import { AROUND_MINUTES, parseSession, queueAroundSession, sessionValue, type AroundSession } from '../lib/free-ride/around-session'
import { useRideFtp } from '../hooks/use-ride-ftp'
import { useAuth } from '../hooks/use-auth'
import { BUTTON_PRIMARY } from './ride-ui'

const total = Math.round(STOPS.reduce((m, id) => m + LEG_METRES[id][0], 0) / 1000)
function location(id: string) {
  const { lng, lat } = OPEN_WORLDS[id]
  return [180 + lng, 90 - lat]
}

// Schematic coastlines. All regional positions use their actual map anchors.
// The adjacent list also serves as a large touch target for close-together pins.
function Atlas({ journal, focus, onPick }: { journal: Journal; focus: string; onPick: (id: string) => void }) {
  const { t } = useTranslation()
  const [x, y] = location(focus)
  const [toX, toY] = location(destination(focus, journal.dir))
  const across = isCrossing(nextStop(focus, journal.dir))
  const leg = across
    ? `M${x} ${y}L${toX} ${toY}`
    : `M${x} ${y}Q${(x + toX) / 2} ${Math.min(y, toY) - Math.abs(toX - x) * 0.16} ${toX} ${toY}`
  return (
    <svg viewBox="0 0 360 160" className="w-full" role="group" aria-label={t('rideApp.around.atlas')}>
      <defs>
        <pattern id="graticule" width="30" height="30" patternUnits="userSpaceOnUse">
          <path d="M30 0H0V30" fill="none" stroke="#264257" strokeWidth=".55" />
        </pattern>
      </defs>
      <rect width="360" height="160" fill="url(#graticule)" />
      <g fill="#295267" stroke="#3b6373" strokeWidth=".75" strokeLinejoin="round">
        <path d="M10 26 24 20 41 22 57 19 79 21 86 31 92 33 97 25 118 36 122 42 110 43 105 53 99 59 99 65 93 60 86 62 81 71 90 69 96 77 103 82 96 83 84 74 75 71 69 62 61 55 56 48 52 38 43 32 31 30 23 35 13 34Z" />
        <path d="M100 16 127 7 162 9 154 18 141 21 138 28 130 30 119 23 107 23ZM94 65l15 3 6 3-10-1Z" />
        <path d="M103 81 113 79 130 88 145 95 141 104 135 109 129 118 122 124 117 136 112 139 115 146 108 142 106 124 104 110 98 99 100 88Z" />
        <path d="M171 54 171 48 178 46 175 40 185 36 191 36 185 30 190 22 205 19 215 24 228 19 240 19 249 14 279 17 300 15 329 22 347 21 359 26 340 30 338 38 328 43 323 38 315 47 307 49 308 58 300 66 289 70 289 79 283 81 279 72 274 74 266 79 260 84 255 74 247 66 235 64 238 72 225 77 217 65 212 58 203 54 196 50 190 45 183 48 181 54Z" />
        <path d="M173 54 193 53 205 58 213 59 223 76 231 78 222 90 220 104 212 113 206 123 198 125 193 115 191 102 185 94 185 85 169 85 163 75 166 62ZM224 107l5-4-1 8-4 4Z" />
        <path d="M293 112 307 106 316 102 322 107 326 101 333 112 333 124 326 129 317 125 308 122 295 125ZM346 128l7-5-3 8-7 5ZM278 88l9 5 7 4 15 1-13 2-12-4ZM290 85l10-3 2 7-7 3ZM317 57l5-9 3 2-4 7ZM172 40l3-9 4 6-1 4ZM155 24h9l-3 3h-6Z" />
      </g>
      {CIRCUIT.map((id, i) => {
        const [a, b] = location(id),
          [c, d] = location(CIRCUIT[(i + 1) % CIRCUIT.length])
        const road = isCrossing(nextStop(id, 1))
        const colour = journal.visited.includes(journal.dir === 1 ? id : CIRCUIT[(i + 1) % CIRCUIT.length])
          ? '#fbb846'
          : road
            ? '#b7eee0'
            : '#7bdcd0'
        return (
          <path
            key={id}
            d={
              road
                ? `M${a} ${b}L${c} ${d}`
                : `M${a} ${b}Q${(a + c) / 2} ${Math.min(b, d) - Math.abs(c - a) * 0.16} ${c} ${d}`
            }
            fill="none"
            stroke={colour}
            strokeWidth={road ? 1.65 : 0.9}
            strokeDasharray={road ? undefined : '2 2'}
          />
        )
      })}
      {CIRCUIT.map((id) => {
        const [a, b] = location(id)
        return (
          <g
            key={id}
            role="button"
            tabIndex={0}
            aria-label={titleOf(id)}
            aria-pressed={focus === id}
            className="cursor-pointer hover:brightness-150"
            onClick={() => onPick(id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onPick(id)
              }
            }}
          >
            <title>{titleOf(id)}</title>
            <circle cx={a} cy={b} r="3.3" fill="transparent" />
            <circle
              cx={a}
              cy={b}
              r="1.85"
              stroke="#082536"
              strokeWidth=".7"
              fill={journal.visited.includes(id) ? '#ffb64d' : '#d3fbfa'}
            />
          </g>
        )
      })}
      <g pointerEvents="none">
        <path d={leg} fill="none" stroke="#fff1ad" strokeWidth="1.7" strokeLinecap="round" />
        <circle key={leg} r="3" fill="#fff" stroke="#103b4d" strokeWidth="1" className="motion-reduce:hidden">
          <animateMotion dur="4s" path={leg} repeatCount="indefinite" />
        </circle>
        <circle cx={x} cy={y} r="7" stroke="#ffbf52" fill="#ffbf52" fillOpacity=".25" />
        <circle cx={x} cy={y} r="3" stroke="#132633" strokeWidth="1.2" fill="#ffbf52" />
      </g>
    </svg>
  )
}

/** Free ride, a time goal or a workout from the library for the next leg */
function SessionPicker({ value, onChange, ftp }: { value: AroundSession; onChange: (s: AroundSession) => void; ftp: number | null }) {
  const { t } = useTranslation()
  const workouts = Object.keys(SESSIONS) as RideSession[]
  return (
    <label className="flex min-w-0 flex-1 flex-col text-xs font-medium text-text-muted sm:max-w-56">
      {t('rideApp.around.session')}
      <select
        data-testid="around-session"
        className="mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-white/20 bg-bg-sunken px-2 text-sm text-white focus-visible:outline-accent"
        value={sessionValue(value)}
        onChange={(event) => onChange(parseSession(event.target.value))}
      >
        <option value="free">{t('rideApp.around.free')}</option>
        <optgroup label={t('rideApp.library.time')}>
          {AROUND_MINUTES.map((n) => <option key={n} value={'time:' + n}>{t('rideApp.around.minutes', { n })}</option>)}
        </optgroup>
        <optgroup label={t('rideApp.around.workouts')}>
          {workouts.map((id) => (
            <option key={id} value={'workout:' + id} disabled={!ftp}>
              {t('indoor.sessions.' + id)} · {SESSIONS[id].minutes} min
            </option>
          ))}
        </optgroup>
      </select>
      {!ftp && <span className="mt-1 text-[11px] text-text-muted">{t('rideApp.around.needFtp')}</span>}
    </label>
  )
}

/** resumeOnly: nothing until a tour has started (Today shows it to continue the tour) */
export function AroundCard({ resumeOnly = false }: { resumeOnly?: boolean } = {}) {
  registerIndoorStrings()
  const { t } = useTranslation()
  const { isAuthenticated, isLoading, user, getToken } = useAuth()
  const ftp = useRideFtp(isAuthenticated ? user?.sub : DEVICE) ?? null
  const [session, setSession] = useState<AroundSession>({ kind: 'free' })
  const sessionName = session.kind === 'time'
    ? t('rideApp.around.name') + ' · ' + t('rideApp.around.minutes', { n: session.minutes })
    : session.kind === 'workout' ? t('indoor.sessions.' + session.id) : ''
  const go = () => queueAroundSession(session, sessionName, ftp)
  // This device's journal, then the account's if another browser rode further
  const { journal } = useAroundJournal(getToken, isAuthenticated, isLoading)
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState(journal.id)
  const playing = journal.metres > 0
  const id = playing ? journal.id : selected
  const focus = isCrossing(selected) ? passes[selected][journal.dir === 1 ? 0 : 1] : selected
  const next = destination(id, journal.dir)
  const completed = journal.visited.filter((key) => !isCrossing(key)).length
  const index = STOPS.indexOf(journal.id)
  const order = STOPS.map((_, i) => STOPS[(index + i * journal.dir + STOPS.length) % STOPS.length])
  const label = playing ? t('rideApp.around.resume') : t('rideApp.around.start')
  const link = hrefFor({ name: 'around', start: playing ? undefined : id })
  const km = (m: number) => (m / 1000).toFixed(1)
  if (resumeOnly && !playing) return null
  return (
    <section
      className={(resumeOnly ? '' : 'mb-4 ') + 'overflow-hidden rounded-card border border-border bg-bg-card text-text-main'}
      data-testid="around-world"
    >
      <div className="relative isolate flex flex-wrap items-center justify-between gap-2 p-3 sm:px-4">
        {!isCrossing(id) && <img alt="" className="absolute inset-0 -z-20 size-full object-cover" src={'/ride/thumbs/world-' + id + '.webp'} />}
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/95 to-black/55" />
        <button
          type="button"
          className="flex min-h-12 flex-1 items-center gap-3 text-left"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Earth className="shrink-0 text-accent" size={29} />
          <span className="flex-1">
            <strong className="block font-display text-lg leading-tight">{t('rideApp.around.name')}</strong>
            <span className="text-xs text-text-muted">
              {playing
                ? t('rideApp.around.log', { n: completed, total: CIRCUIT.length, km: km(journal.metres), days: journal.days })
                : t('rideApp.around.stats', { n: CIRCUIT.length, km: total, passes: Object.keys(passes).length })}
            </span>
          </span>
          <ChevronDown size={18} className={open ? 'rotate-180' : ''} />
        </button>
        <div className="flex w-full flex-wrap items-end gap-2 sm:ml-4 sm:w-auto">
          <SessionPicker value={session} onChange={setSession} ftp={ftp} />
          <a href={link} onClick={go} className={BUTTON_PRIMARY + ' w-full sm:w-auto'}>
            {label} · {titleOf(id)} <ArrowRight size={16} />
          </a>
        </div>
      </div>
      {open && (
        <div className="grid border-t border-white/10 md:grid-cols-[1.4fr_1fr]">
          <div className="self-center px-4 pb-4">
            <Atlas journal={journal} focus={focus} onPick={setSelected} />
            <div className="mb-2 flex items-center justify-between gap-3">
              <span className="text-sm font-bold text-accent">
                {titleOf(selected)} → {titleOf(destination(selected, journal.dir))}
              </span>
              <span className="text-sm tabular-nums">{km(LEG_METRES[selected][journal.dir === 1 ? 0 : 1])} km</span>
            </div>
            <p className="text-sm text-text-main">
              {t(playing ? 'rideApp.around.saved' : 'rideApp.around.choose', {
                name: titleOf(journal.id),
                km: km(journal.at),
              })}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-text-muted">
              <Mountain size={15} />
              {t('rideApp.around.pass')} <Ship size={15} className="ml-3" />
              {t('rideApp.around.ferry')}
            </div>
            {journal.visited.length === STOPS.length && (
              <strong className="mt-3 block text-warning">{t('rideApp.around.complete')}</strong>
            )}
          </div>
          <div className="max-h-64 overflow-auto border-t border-white/10 md:max-h-80 md:border-l md:border-t-0">
            {order.map((key) => {
              const pass = isCrossing(key)
              const via = nextStop(key, journal.dir)
              return (
                <button
                  type="button"
                  key={key}
                  aria-pressed={key === selected}
                  onClick={() => setSelected(key)}
                  className="flex min-h-12 w-full items-center gap-3 border-b border-white/10 px-4 py-2 text-left text-sm hover:bg-white/5 aria-pressed:bg-accent-soft aria-pressed:text-accent"
                >
                  {pass ? (
                    <Mountain className="mx-3 text-accent" size={20} />
                  ) : (
                    <img
                      src={'/ride/thumbs/world-' + key + '.webp'}
                      className="h-8 w-11 rounded object-cover"
                      alt=""
                      loading="lazy"
                    />
                  )}
                  <span className="flex-1 font-semibold">{titleOf(key)}</span>
                  {journal.visited.includes(key) && <Check size={16} className="text-warning" />}
                  {!pass && !isCrossing(via) && <Ship size={15} className="text-text-muted" />}
                </button>
              )
            })}
          </div>
          <TravelBook key={JSON.stringify([focus,user?.sub])} focus={focus} journal={journal}/>
          <a
            className="flex min-h-12 items-center justify-center gap-2 border-t border-white/10 text-sm font-bold text-accent md:col-span-2"
            href={link}
            onClick={go}
          >
            {label} · {titleOf(id)} → {titleOf(next)}
          </a>
        </div>
      )}
    </section>
  )
}

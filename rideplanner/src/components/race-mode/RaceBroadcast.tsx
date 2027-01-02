import { memo, useEffect, useId, useMemo, useRef } from 'react'
import { FlagTriangleRight, Gauge, Video } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { JerseyPalette } from '../../lib/race/jerseys'
import type { RaceBroadcast } from '../../lib/race/broadcast'
import { clockText } from '../../lib/race/race-view'
import type { TvCard } from '../../lib/race/tv-director'
import { TvGrade } from '../world3d/TvGrade'
import { JerseyBadge } from './JerseyBadge'
import './broadcast.css'

const Slope = memo(function Slope({ id, values, length }: { id: string; values: number[]; length: number }) {
  return (
    <linearGradient id={id}>
      {values.slice(1).map((v, i) => {
        const grade = ((v - values[i]) * (values.length - 1)) / Math.max(1, length)
        return (
          <stop
            key={i}
            offset={i / (values.length - 1)}
            stopColor={grade < 0.05 ? '#6cb92d' : grade < 0.075 ? '#f5b400' : grade < 0.095 ? '#fc7312' : '#f2232c'}
          />
        )
      })}
    </linearGradient>
  )
})

function Profile({ card }: { card: TvCard }) {
  const clip = useId()
  const slope = useId()
  const wash = useId()
  const segment = useId()
  const line = useId()
  const course = card.title === 'profile'
  const values = card.chart!
  const sprint = card.countdown === 'sprint'
  const mountain = card.title === 'climb' || card.countdown === 'kom'
  const { y, path } = useMemo(() => {
    const min = Math.min(...values)
    const range = Math.max(...values) - min
    // Don't turn two metres of noise on a flat run-in into a mountain.
    const scale = 37 / Math.max(sprint ? 45 : 1, range)
    const y = (v: number) => 27.5 - (v - min - range / 2) * scale
    const path = values.map((v, i) => (i ? 'L' : 'M') + (i * 300) / (values.length - 1) + ' ' + y(v)).join(' ')
    return { y, path }
  }, [values, sprint])
  const at = Math.max(0, Math.min(1, card.progress ?? 1))
  const end = card.approach && card.lengthM ? Math.min(1, at + card.approach.metres / card.lengthM) : at
  // The marker follows the drawn polyline between samples, even on a steep ramp.
  const pos = (x: number) => {
    const index = Math.max(0, Math.min(1, x)) * (values.length - 1)
    const i = Math.floor(index)
    return y(values[i] + (values[Math.ceil(index)] - values[i]) * (index - i))
  }
  return (
    <svg viewBox="-7 0 316 52" className="tv-profile" aria-hidden="true">
      {mountain && <Slope id={slope} values={values} length={card.lengthM ?? 1} />}
      {course && (
        <>
          <linearGradient id={wash} x2="0" y2="1">
            <stop stopColor="#92bbda" stopOpacity=".75" />
            <stop offset="1" stopColor="#446987" stopOpacity=".24" />
          </linearGradient>
          <path d="M0 5V52 M75 5V52 M150 5V52 M225 5V52 M300 5V52" stroke="white" opacity=".22" strokeDasharray="2 2" />
        </>
      )}
      <defs>
        <path id={line} d={path} fill="none" />
      </defs>
      <clipPath id={clip}>
        <rect width={300 * at} height="52" />
      </clipPath>
      <path d={path + ' V52 H0 Z'} fill={mountain ? `url(#${slope})` : course ? `url(#${wash})` : '#ffffff38'} />
      <use href={`#${line}`} stroke="white" strokeWidth="2" strokeDasharray={card.countdown ? '5 3' : undefined} />
      <use
        href={`#${line}`}
        clipPath={`url(#${clip})`}
        stroke={mountain ? 'white' : sprint ? '#38ef88' : 'var(--tv-accent)'}
        strokeWidth="3"
        fill="none"
      />
      {end > at && (
        <g className="tv-profile-ahead" fill="var(--tv-accent)">
          <clipPath id={segment}>
            <rect x={300 * at} width={300 * (end - at)} height="52" />
          </clipPath>
          <rect x={300 * at} y="4" width={300 * (end - at)} height="48" opacity=".16" />
          <use href={`#${line}`} clipPath={`url(#${segment})`} stroke="var(--tv-accent)" strokeWidth="4" />
          {end < 1 && <circle cx={300 * end} cy={pos(end)} r="3" stroke="var(--tv-ink)" />}
        </g>
      )}
      {(course || card.countdown) && (
        <g>
          <path d="M300 4 V52" stroke="white" strokeWidth="1.5" />
          <path fill="white" d="M284 4h16v12h-16z" />
          <path fill="var(--tv-ink)" d="M284 4h4v4h-4z M292 4h4v4h-4z M288 8h4v4h-4z M296 8h4v4h-4z M284 12h4v4h-4z M292 12h4v4h-4z" />
        </g>
      )}
      {card.markers?.map((m, i) => (
        <circle key={i} cx={300 * m.at} cy={pos(m.at)} r="4" fill={m.sprint ? '#12be4a' : '#f32c32'} stroke="white" />
      ))}
      {card.peloton && at - card.peloton.progress >= .055 && (
        <g transform={`translate(${300 * card.peloton.progress} ${pos(card.peloton.progress)})`}
          fill="#9adfff" stroke="var(--tv-ink)" strokeWidth="1.8">
          <circle cx="-3" cy="2" r="3.6" />
          <circle cx="3" cy="2" r="3.6" />
          <circle cy="-3" r="3.6" />
        </g>
      )}
      {card.progress !== undefined && (
        <g transform={`translate(${300 * at} ${pos(at)})`}>
          <path d="M0 -9 V52" stroke="white" strokeOpacity=".6" strokeWidth="1.5" />
          <circle r="5" fill="var(--tv-accent)" stroke="var(--tv-ink)" strokeWidth="2" />
        </g>
      )}
    </svg>
  )
}

interface BroadcastStage {
  n: number
  total: number
}

export function BroadcastCard({ card, palette, stage }: { card: TvCard; palette?: JerseyPalette; stage?: BroadcastStage }) {
  const { t, i18n } = useTranslation()
  const { distance, axis, grade } = useMemo(() => ({
    distance: new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    axis: new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }),
    grade: new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1, signDisplay: 'exceptZero' }),
  }), [i18n.language])
  const headline = card.remainingM !== undefined && card.remainingM >= 1000
    ? distance.format(card.remainingM / 1000) + ' km'
    : card.headline
  const length = card.title === 'profile' ? card.lengthM : undefined
  return (
    <section
      className="tv-card"
      data-testid={card.countdown ? 'race-broadcast-line-alert' : 'race-tv-card'}
      data-kind={card.countdown ?? card.title}
      role={card.countdown ? undefined : 'status'}
    >
      <header>
        {card.jersey && <JerseyBadge palette={palette} jersey={card.jersey} size={24} />}
        {t('raceMode.tv.' + card.title)}
        {card.approach && (
          <span className="tv-approach">
            {card.approach.metres} m
            <b>{grade.format(card.approach.grade)}%</b>
          </span>
        )}
        {card.title === 'profile' && stage && stage.total > 1 && (
          <span className="tv-stage">{t('raceMode.stageOf', { n: stage.n, total: stage.total })}</span>
        )}
      </header>
      {headline && <strong>{headline}</strong>}
      {card.rows?.map((row, i) => (
        <div className="tv-row" key={i}>
          {card.title !== 'chase' && <b>{i + 1}</b>}
          {row.jersey && <JerseyBadge palette={palette} jersey={row.jersey} size={20} />}
          <span>{card.title === 'chase' ? t(i ? 'raceMode.pelotonGroup' : 'raceMode.tv.break') : row.name}</span>
          <em>{row.value}</em>
        </div>
      ))}
      {card.detail && (
        <footer>
          {card.title === 'chase' && t('raceMode.tv.catch') + ' '}
          {card.detail}
        </footer>
      )}
      {card.chart && <Profile card={card} />}
      {card.peloton && (
        <div className="tv-peloton-gap">
          <svg width="16" height="14" viewBox="-8 -7 16 14" aria-hidden="true" fill="currentColor" stroke="var(--tv-ink)">
            <circle cx="-3" cy="2" r="3.6" />
            <circle cx="3" cy="2" r="3.6" />
            <circle cy="-3" r="3.6" />
          </svg>
          {t('raceMode.pelotonGroup')}
          <b>+{clockText(card.peloton.gapS)}</b>
        </div>
      )}
      {length !== undefined && length > 0 && (
        <div className="tv-kilometres">
          {[0, 1, 2, 3, 4].map((quarter) => (
            <span key={quarter}>
              {axis.format((length * quarter) / 4000)}
              {quarter === 4 && ' km'}
            </span>
          ))}
        </div>
      )}
    </section>
  )
}

// The world updates speed, power and camera telemetry more often than
// the race publishes a new group snapshot.
export const RaceBroadcastOverlay = memo(function RaceBroadcastOverlay({
  broadcast,
  palette,
  stage,
  raceName,
  focusedGroup,
  onFocusGroup,
  onClose,
  card,
}: {
  palette?: JerseyPalette
  stage?: BroadcastStage
  broadcast: RaceBroadcast
  raceName: string
  focusedGroup: number | null
  onFocusGroup?: (id: number | null) => void
  onClose: () => void
  card?: TvCard | null
}) {
  const { t, i18n } = useTranslation()
  const kilometres = useMemo(
    () => new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    [i18n.language],
  )
  const km = broadcast.kmToGo
  const onAir = focusedGroup ?? card?.focus ?? broadcast.groups.find((group) => group.isPlayer)?.id
  const current = useRef<HTMLButtonElement>(null)
  // Follow camera cuts on narrow displays. Let viewers scroll freely between
  // cuts, even as the race clock and the gaps update.
  useEffect(() => {
    const button = current.current
    const list = button?.closest('ol')
    if (!button || !list || list.scrollWidth <= list.clientWidth) return
    const item = button.getBoundingClientRect()
    const rail = list.getBoundingClientRect()
    if (item.right > rail.right) list.scrollLeft += item.right - rail.right
    else if (item.left < rail.left) list.scrollLeft += item.left - rail.left
  }, [onAir])
  const labels = { break: 'broadcastBreak', chase: 'chaseGroup', peloton: 'pelotonGroup', gruppetto: 'gruppettoGroup' }
  const distance =
    km <= 0
      ? t('raceMode.tv.finish')
      : km < 1
        ? Math.ceil(km * 1000) + ' m'
        : kilometres.format(km) + ' km'
  return (
    <section className="tv-air" aria-label={raceName} data-testid="race-broadcast">
      <div className="tv-strip">
        <strong data-final={km <= 1} title={km <= 1 ? t('raceMode.tv.final') : raceName}>
          <FlagTriangleRight size={19} fill="currentColor" aria-hidden="true" />
          <span>
            {km > 0 && <small>{t(km <= 1 ? 'raceMode.tv.final' : 'world3d.toGo')}</small>}
            {distance}
          </span>
          <i aria-hidden="true" style={{ transform: 'scaleX(' + broadcast.leaderProgress + ')' }} />
        </strong>
        {km > 0 && (
          <ol data-testid="race-broadcast-groups">
            {broadcast.groups.map((group, i) => {
              const label = group.riderName
                ? (group.size === 1 ? '' : t('raceMode.tv.group') + ' ') + group.riderName
                : t('raceMode.' + labels[group.label])
              const focused = focusedGroup === group.id
              const grade = group.id === onAir ? group.gradePct : undefined
              const gap = i ? '+' + clockText(group.gapToLeadS) : ''
              const description = [
                label,
                gap,
                grade != null && t('world3d.grade') + ' ' + grade.toLocaleString(i18n.language) + '%',
                t('raceMode.broadcastRiders', { count: group.size, n: group.size }),
                group.isPlayer && t('raceMode.broadcastYourGroup'),
              ]
                .filter(Boolean)
                .join(' · ')
              return (
                <li key={group.id}>
                  <button
                    type="button"
                    disabled={!onFocusGroup}
                    aria-pressed={focused}
                    title={description}
                    onClick={() => onFocusGroup?.(focused ? null : group.id)}
                    aria-label={t('raceMode.broadcastFocus', { group: description })}
                    data-testid={`race-broadcast-group-${group.id}`}
                    data-focused={focused}
                    data-onair={group.id === onAir}
                    ref={group.id === onAir ? current : undefined}
                  >
                    <b>{i + 1}</b>
                    <span className="tv-group">
                      <span>{group.isPlayer && group.size === 1 ? <mark>{label}</mark> : label}</span>
                      <small>
                        {group.isPlayer && group.size > 1 && <mark>{t('raceMode.you')}</mark>}
                        {t('raceMode.broadcastRiders', { count: group.size, n: group.size })}
                      </small>
                    </span>
                    <span
                      className="tv-shirts"
                      data-testid={`race-broadcast-jerseys-${group.id}`}
                      data-jerseys={group.jerseys.join(',')}
                    >
                      {group.jerseys.map((j) => (
                        <JerseyBadge palette={palette} key={j} jersey={j} size={21} />
                      ))}
                    </span>
                    {gap && <span className="tv-gap">{gap}</span>}
                    {grade != null && <TvGrade percent={grade} />}
                    {onFocusGroup && group.id === onAir && <Video aria-hidden="true" className="tv-camera" size={16} fill="currentColor" />}
                  </button>
                </li>
              )
            })}
          </ol>
        )}
      </div>
      <button
        className="tv-logo"
        type="button"
        onClick={onClose}
        aria-label={t('raceMode.broadcastHide')}
        title={t('raceMode.tv.data')}
      >
        <img src="/ride/icon.svg" width="25" height="25" alt="" />
        <span>RidePlanner</span>
        <em>{t('raceMode.broadcastLive')}</em>
        <span className="tv-data"><Gauge size={17} />{t('raceMode.tv.data')}</span>
      </button>
      {card && <BroadcastCard key={card.title} card={card} palette={palette} stage={stage} />}
    </section>
  )
})

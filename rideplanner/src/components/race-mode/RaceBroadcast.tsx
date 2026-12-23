import { useId } from 'react'
import { FlagTriangleRight, Gauge } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { RaceBroadcast } from '../../lib/race/broadcast'
import { clockText } from '../../lib/race/race-view'
import type { TvCard } from '../../lib/race/tv-director'
import { JerseyBadge } from './JerseyBadge'
import './broadcast.css'

function Profile({ card }: { card: TvCard }) {
  const clip = useId()
  const slope = useId()
  const values = card.chart!
  const min = Math.min(...values)
  const span = Math.max(1, Math.max(...values) - min)
  const y = (v: number) => (card.countdown === 'sprint' ? 28 : 46 - (37 * (v - min)) / span)
  const path = values.map((v, i) => (i ? 'L' : 'M') + (i * 300) / (values.length - 1) + ' ' + y(v)).join(' ')
  const at = card.progress ?? 1
  const pos = (x: number) => y(values[Math.round(x * (values.length - 1))])
  return (
    <svg viewBox="-4 0 313 52" className="tv-profile" aria-hidden="true">
      {card.title === 'climb' && (
        <linearGradient id={slope}>
          {values.slice(1).map((v, i) => {
            const grade = ((v - values[i]) * (values.length - 1)) / Math.max(1, card.lengthM ?? 1)
            return (
              <stop
                key={i}
                offset={i / (values.length - 1)}
                stopColor={grade < 0.05 ? '#6cb92d' : grade < 0.075 ? '#f5b400' : grade < 0.095 ? '#fc7312' : '#f2232c'}
              />
            )
          })}
        </linearGradient>
      )}
      <clipPath id={clip}>
        <rect width={300 * at} height="52" />
      </clipPath>
      <path d={path + ' V52 H0 Z'} fill={card.title === 'climb' ? `url(#${slope})` : '#ffffff38'} />
      <path d={path} fill="none" stroke="white" strokeWidth="2" strokeDasharray={card.countdown ? '5 3' : undefined} />
      <path
        d={path}
        clipPath={`url(#${clip})`}
        stroke={card.title === 'climb' ? 'white' : 'var(--tv-accent)'}
        strokeWidth="3"
        fill="none"
      />
      {card.countdown && <path d="M299 4 V47 M280 5 H299 V18 H280 Z" stroke="white" fill="#ffffffaa" strokeWidth="2" />}
      {card.markers?.map((m, i) => (
        <circle key={i} cx={300 * m.at} cy={pos(m.at)} r="4" fill={m.sprint ? '#12be4a' : '#f32c32'} stroke="white" />
      ))}
      {card.progress !== undefined && <circle cx={300 * at} cy={pos(at)} r="4" fill="white" stroke="#101c2a" />}
    </svg>
  )
}

export function BroadcastCard({ card }: { card: TvCard }) {
  const { t } = useTranslation()
  return (
    <section
      className="tv-card"
      data-testid={card.countdown ? 'race-broadcast-line-alert' : 'race-tv-card'}
      data-kind={card.countdown ?? card.title}
      role={card.countdown ? undefined : 'status'}
    >
      <header>
        {card.jersey && <JerseyBadge jersey={card.jersey} size={24} />}
        {t('raceMode.tv.' + card.title)}
      </header>
      {card.headline && <strong>{card.headline}</strong>}
      {card.rows?.map((row, i) => (
        <div className="tv-row" key={i}>
          {card.title !== 'chase' && <b>{i + 1}</b>}
          {row.jersey && <JerseyBadge jersey={row.jersey} size={20} />}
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
    </section>
  )
}

export function RaceBroadcastOverlay({
  broadcast,
  raceName,
  focusedGroup,
  onFocusGroup,
  onClose,
  card,
}: {
  broadcast: RaceBroadcast
  raceName: string
  focusedGroup: number | null
  onFocusGroup?: (id: number | null) => void
  onClose: () => void
  card?: TvCard | null
}) {
  const { t, i18n } = useTranslation()
  const km = broadcast.kmToGo
  const labels = { break: 'broadcastBreak', chase: 'chaseGroup', peloton: 'pelotonGroup', gruppetto: 'gruppettoGroup' }
  const distance =
    km <= 0
      ? t('raceMode.tv.finish')
      : km < 1
        ? Math.ceil(km * 1000) + ' m'
        : km.toLocaleString(i18n.language, { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' km'
  return (
    <section className="tv-air" aria-label={raceName} data-testid="race-broadcast">
      <div className="tv-strip">
        <strong data-final={km <= 1} title={km <= 1 ? t('raceMode.tv.final') : raceName}>
          <FlagTriangleRight size={18} fill="currentColor" />
          {km > 0 && km <= 1 && <span className="hidden lg:inline">{t('raceMode.tv.final')} · </span>}
          {distance}
        </strong>
        {km > 0 && (
          <ol data-testid="race-broadcast-groups">
            {broadcast.groups.map((group, i) => {
              const label = group.riderName
                ? (group.size === 1 ? '' : t('raceMode.tv.group') + ' ') + group.riderName
                : t('raceMode.' + labels[group.label])
              const focused = focusedGroup === group.id
              const gap = i ? '+' + clockText(group.gapToLeadS) : ''
              const description = [
                label,
                gap,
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
                    data-onair={
                      focusedGroup === null ? (card?.focus != null ? card.focus === group.id : group.isPlayer) : focused
                    }
                  >
                    <b>{i + 1}</b>
                    <span>{label}</span>
                    <span
                      className="tv-shirts"
                      data-testid={`race-broadcast-jerseys-${group.id}`}
                      data-jerseys={group.jerseys.join(',')}
                    >
                      {group.jerseys.map((j) => (
                        <JerseyBadge key={j} jersey={j} size={21} />
                      ))}
                    </span>
                    {gap}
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
        <Gauge size={17} />
      </button>
      {card && <BroadcastCard key={card.title} card={card} />}
    </section>
  )
}

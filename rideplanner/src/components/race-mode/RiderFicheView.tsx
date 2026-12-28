import { TitleHistory } from '../../ride/WorldChampionships'
import { Calendar, ChevronRight, Flame, Shield, Trophy } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Jersey } from '../../lib/race/jerseys'
import { nationalityInfo, type FormState } from '../../lib/race/season-roster'
import type { RiderFiche } from '../../lib/race/ucr'
import { CARD, LABEL } from '../../ride/ride-ui'
import { DifficultyChip } from './DifficultyChip'
import { JerseyBadge } from './JerseyBadge'
import { KitDot } from './StandingsTable'

const RATING_KEYS = ['climb', 'sprint', 'punch', 'flat', 'endurance', 'descent'] as const

function ratingBarColour(value: number): string {
  if (value >= 86) return 'bg-accent'
  if (value >= 76) return 'bg-[#3ccf6e]'
  if (value >= 66) return 'bg-[#f3c623]'
  return 'bg-text-muted/70'
}

function formBadge(state: FormState): { key: string; cls: string } {
  switch (state) {
    case 'peaking': return { key: 'raceMode.ucr.formPeaking', cls: 'bg-[#3ccf6e]/20 text-[#3ccf6e]' }
    case 'good': return { key: 'raceMode.ucr.formGood', cls: 'bg-accent-soft text-accent' }
    case 'offPeak': return { key: 'raceMode.ucr.formOffPeak', cls: 'bg-white/10 text-text-muted' }
    default: return { key: 'raceMode.ucr.formSteady', cls: 'bg-bg-sunken text-text-muted' }
  }
}

function FormCurveChart({ curve, currentMonth, labels }: { curve: readonly number[]; currentMonth: number; labels: readonly string[] }) {
  if (curve.length !== 12) return null
  const W = 480
  const H = 86
  const chartBottom = 64
  const padX = 18
  const padY = 10
  const stepX = (W - padX * 2) / 11
  const yOf = (v: number) => chartBottom - padY - ((v + 1) / 2) * (chartBottom - padY * 2)
  const pts = curve.map((v, i) => `${(padX + i * stepX).toFixed(1)},${yOf(v).toFixed(1)}`)
  const cx = padX + currentMonth * stepX
  const cy = yOf(curve[currentMonth] ?? 0)
  return (
    <div className="mt-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" aria-hidden="true">
        <line x1={padX} y1={yOf(0)} x2={W - padX} y2={yOf(0)} className="stroke-border-strong" strokeWidth="1" strokeDasharray="3 3" />
        <polygon points={`${padX},${chartBottom - padY} ${pts.join(' ')} ${W - padX},${chartBottom - padY}`} className="fill-accent/15" />
        <polyline points={pts.join(' ')} className="fill-none stroke-accent" strokeWidth="2.2" strokeLinejoin="round" />
        <circle cx={cx} cy={cy} r="5" className="fill-accent stroke-bg-card" strokeWidth="2.5" />
        {labels.map((m, i) => (
          <text
            key={i}
            x={padX + i * stepX}
            y={H - 4}
            textAnchor="middle"
            className={i === currentMonth ? 'fill-accent text-[11px] font-bold' : 'fill-text-muted text-[11px]'}
          >
            {m.slice(0, 1)}
          </text>
        ))}
      </svg>
    </div>
  )
}

/**
 * Full rider dossier ("fiche"): identity & team kit, UCR rank & points breakdown,
 * season palmarès, seasonal form arc, scouting ratings, race-by-race history, and teammates.
 */
export function RiderFicheView({
  fiche,
  onSelectRider,
  riderHref,
  raceHref,
}: {
  fiche: RiderFiche
  onSelectRider?: (rosterId: string) => void
  riderHref?: (rosterId: string) => string
  raceHref?: (clientId: string) => string
}) {
  const { t } = useTranslation()
  const nat = nationalityInfo(fiche.nationality)
  const allJerseys: Array<{ jersey: Jersey; count: number }> = [
    { jersey: 'yellow', count: fiche.jerseys.yellow },
    { jersey: 'green', count: fiche.jerseys.green },
    { jersey: 'polka', count: fiche.jerseys.polka },
    { jersey: 'white', count: fiche.jerseys.white },
  ]
  const jerseyEntries = allJerseys.filter((j) => j.count > 0)

  const hasBreakdown = fiche.breakdown.oneDay + fiche.breakdown.gc + fiche.breakdown.stages + fiche.breakdown.jerseys > 0
  const displayName = fiche.isUser ? t('raceMode.you') : fiche.name

  const renderTeammate = (m: RiderFiche['teammates'][number]) => {
    const mNat = nationalityInfo(m.nationality)
    const content = (
      <>
        <KitDot colour={m.colour} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[14px] font-semibold text-text-main">
              {m.rosterId === 'user' ? t('raceMode.you') : m.name}
            </span>
            <span className="text-[12px]" aria-hidden="true">{mNat.flag}</span>
          </span>
          <span className="block truncate text-[12px] text-text-muted">
            {t(`raceMode.personality.${m.personality}`)} · {t(`raceMode.role.${m.role}`)}
          </span>
        </span>
        <span className="shrink-0 text-right tabular-nums">
          <span className="block text-[13px] font-semibold text-text-main">{m.points ? `#${m.rank}` : '—'}</span>
          <span className="block text-[12px] text-text-muted">{t('raceMode.ucr.ptsShort', { pts: m.points })}</span>
        </span>
        {(onSelectRider || riderHref) && <ChevronRight size={16} className="shrink-0 text-text-muted" aria-hidden="true" />}
      </>
    )
    const cls = 'flex w-full min-h-12 items-center gap-2.5 rounded-lg border border-border bg-bg-card px-3 py-2 text-left hover:border-border-strong hover:bg-bg-sunken focus-visible:outline-2 focus-visible:outline-accent'
    if (onSelectRider) {
      return (
        <button key={m.rosterId} type="button" onClick={() => onSelectRider(m.rosterId)} className={cls}>
          {content}
        </button>
      )
    }
    if (riderHref) {
      return (
        <a key={m.rosterId} href={riderHref(m.rosterId)} className={cls}>
          {content}
        </a>
      )
    }
    return (
      <div key={m.rosterId} className={cls}>
        {content}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4" data-testid="rider-fiche">
      <TitleHistory id={fiche.rosterId} />
      {/* Identity card */}
      <section className={`${CARD} overflow-hidden`}>
        <div
          className="h-2.5 w-full"
          style={{ background: `linear-gradient(90deg, ${fiche.colour} 0%, ${fiche.colour} 72%, ${fiche.secondaryColour} 72%, ${fiche.secondaryColour} 100%)` }}
          aria-hidden="true"
        />
        <div className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-[28px] font-bold leading-tight text-text-main">
                {displayName}
              </h2>
              {fiche.nickname && !fiche.isUser && (
                <p className="text-[14px] italic text-text-muted">“{fiche.nickname}”</p>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-text-muted">
                {!fiche.isUser && (
                  <span className="inline-flex items-center gap-1 font-medium text-text-main">
                    <span aria-hidden="true">{nat.flag}</span>
                    {nat.uci}
                  </span>
                )}
                <span>{fiche.age} yrs</span>
                {fiche.age <= 25 && (
                  <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-semibold text-text-main">
                    {t('raceMode.u25Tag')}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 font-medium text-text-main">
                  <KitDot colour={fiche.colour} />
                  {fiche.teamName}
                  <span className="text-text-muted">({fiche.teamCode})</span>
                </span>
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[12px] font-semibold text-accent">
                {fiche.isUser ? t('raceMode.role.leader') : t(`raceMode.personality.${fiche.personality}`)}
              </span>
              {!fiche.isUser && (
                <span className="inline-flex items-center gap-1 text-[12px] text-text-muted">
                  <Shield size={12} aria-hidden="true" />
                  {t(`raceMode.role.${fiche.role}`)}
                </span>
              )}
            </div>
          </div>

          {/* UCR standing banner */}
          <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-bg-sunken p-3 sm:grid-cols-3">
            <div>
              <span className={LABEL}>{t('raceMode.ucr.rank')}</span>
              <p className="font-display text-[28px] font-bold leading-none text-text-main tabular-nums" data-testid="fiche-ucr-rank">
                {fiche.points ? `#${fiche.rank}` : '—'}
              </p>
              <span className="mt-0.5 block text-[12px] text-text-muted">
                {t('raceMode.ucr.bestTen')}
              </span>
            </div>
            <div>
              <span className={LABEL}>{t('raceMode.ucr.points')}</span>
              <p className="font-display text-[28px] font-bold leading-none text-accent tabular-nums" data-testid="fiche-ucr-points">
                {fiche.points}
              </p>
              <span className="mt-0.5 block text-[12px] text-text-muted">{t('raceMode.ucr.fullName')}</span>
            </div>
            {fiche.specialtyRank !== null && fiche.specialtyTotal !== null && (
              <div className="col-span-2 sm:col-span-1">
                <span className={LABEL}>{t('raceMode.ucr.scouting')}</span>
                <p className="font-display text-[22px] font-semibold leading-tight text-text-main tabular-nums">
                  {t('raceMode.ucr.specialtyRank', {
                    rank: fiche.specialtyRank,
                    specialty: t(`raceMode.personality.${fiche.personality}`),
                  })}
                </p>
                <span className="mt-0.5 block text-[12px] text-text-muted">
                  {t('raceMode.ratings.overall')}: {fiche.ratings.overall}
                </span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Season KPIs */}
      <section aria-label={t('raceMode.ucr.palmares')} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className={`${CARD} p-3`}>
          <span className={LABEL}>{t('raceMode.ucr.races')}</span>
          <p className="font-display text-[24px] font-semibold leading-tight tabular-nums">{fiche.races}</p>
          <span className="text-[12px] text-text-muted tabular-nums">{fiche.raceDays} {t('raceMode.ucr.raceDays').toLowerCase()}</span>
        </div>
        <div className={`${CARD} p-3`}>
          <span className={LABEL}>{t('raceMode.ucr.wins')}</span>
          <p className="font-display text-[24px] font-semibold leading-tight tabular-nums">{fiche.wins}</p>
          <span className="text-[12px] text-text-muted tabular-nums">{fiche.stageWins} {t('raceMode.ucr.stageWins').toLowerCase()}</span>
        </div>
        <div className={`${CARD} p-3`}>
          <span className={LABEL}>{t('raceMode.ucr.podiums')}</span>
          <p className="font-display text-[24px] font-semibold leading-tight tabular-nums">{fiche.podiums}</p>
          <span className="text-[12px] text-text-muted tabular-nums">{fiche.top10s} {t('raceMode.ucr.top10s').toLowerCase()}</span>
        </div>
        <div className={`${CARD} p-3`}>
          {fiche.isUser ? (
            <>
              <span className={LABEL}>{t('raceMode.ucr.top10s')}</span>
              <p className="font-display text-[24px] font-semibold leading-tight tabular-nums">{fiche.top10s}</p>
              <span className="text-[12px] text-text-muted">{t('raceMode.ucr.palmares')}</span>
            </>
          ) : (
            <>
              <span className={LABEL}>{t('raceMode.ucr.h2h')}</span>
              <p className="font-display text-[24px] font-semibold leading-tight tabular-nums">
                {t('raceMode.ucr.h2hValue', { you: fiche.h2h.userAhead, bot: fiche.h2h.botAhead })}
              </p>
              <span className="text-[12px] text-text-muted">{t('raceMode.you')} – {displayName.split(' ').at(-1)}</span>
            </>
          )}
        </div>
      </section>

      {/* Jerseys & points breakdown */}
      {(jerseyEntries.length > 0 || hasBreakdown) && (
        <section className={`${CARD} p-4`}>
          {jerseyEntries.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-2">
              {jerseyEntries.map(({ jersey, count }) => (
                <span key={jersey} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-bg-sunken px-2.5 py-1 text-[13px] font-semibold tabular-nums">
                  <JerseyBadge jersey={jersey} size={16} />
                  ×{count}
                </span>
              ))}
            </div>
          )}
          {hasBreakdown && (
            <div>
              <h3 className={LABEL}>{t('raceMode.ucr.breakdown')}</h3>
              <div className="mt-2 grid grid-cols-2 gap-2 text-[13px] sm:grid-cols-4">
                <div className="rounded-lg bg-bg-sunken px-2.5 py-1.5">
                  <span className="block text-text-muted">{t('raceMode.ucr.breakdownOneDay')}</span>
                  <span className="font-semibold tabular-nums">{fiche.breakdown.oneDay}</span>
                </div>
                <div className="rounded-lg bg-bg-sunken px-2.5 py-1.5">
                  <span className="block text-text-muted">{t('raceMode.ucr.breakdownGc')}</span>
                  <span className="font-semibold tabular-nums">{fiche.breakdown.gc}</span>
                </div>
                <div className="rounded-lg bg-bg-sunken px-2.5 py-1.5">
                  <span className="block text-text-muted">{t('raceMode.ucr.breakdownStages')}</span>
                  <span className="font-semibold tabular-nums">{fiche.breakdown.stages}</span>
                </div>
                <div className="rounded-lg bg-bg-sunken px-2.5 py-1.5">
                  <span className="block text-text-muted">{t('raceMode.ucr.breakdownJerseys')}</span>
                  <span className="font-semibold tabular-nums">{fiche.breakdown.jerseys}</span>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Seasonal form & hot streak (AI riders) */}
      {!fiche.isUser && (
        <section className={`${CARD} p-4`} data-testid="fiche-form-card">
          {(() => {
            const months = t('raceMode.ucr.monthsShort', { returnObjects: true })
            const monthList = Array.isArray(months) && months.length === 12 ? (months as string[]) : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
            const badge = formBadge(fiche.form.state)
            const curMonth = new Date().getUTCMonth()
            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-[18px] font-semibold">{t('raceMode.ucr.formTitle')}</h3>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {fiche.form.hotStreak && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-0.5 text-[12px] font-semibold text-accent">
                        <Flame size={12} aria-hidden="true" />
                        {t('raceMode.ucr.hotStreak')}
                      </span>
                    )}
                    <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${badge.cls}`}>
                      {t(badge.key)}
                    </span>
                  </div>
                </div>
                <p className="mt-1 text-[13px] text-text-muted">
                  {t('raceMode.ucr.usuallyPeaks', { month: monthList[fiche.form.peakMonth] ?? '' })}
                </p>
                <FormCurveChart curve={fiche.formCurve} currentMonth={curMonth} labels={monthList} />
              </>
            )
          })()}
        </section>
      )}

      {/* Scouting ratings (AI riders) */}
      {!fiche.isUser && (
        <section className={`${CARD} p-4`}>
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="font-display text-[18px] font-semibold">{t('raceMode.ucr.scouting')}</h3>
            <span className="text-[14px] font-semibold text-accent tabular-nums">
              {t('raceMode.ratings.overall')} {fiche.ratings.overall}
            </span>
          </div>
          <p className="mt-1 text-[13px] text-text-muted">{t(`raceMode.personalityHint.${fiche.personality}`)}</p>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {RATING_KEYS.map((key) => {
              const value = fiche.ratings[key]
              const pct = Math.round(((value - 50) / 49) * 100)
              return (
                <div key={key} className="flex items-center gap-2.5">
                  <span className="w-20 shrink-0 text-[13px] text-text-muted">{t(`raceMode.ratings.${key}`)}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-bg-sunken" role="meter" aria-valuemin={50} aria-valuemax={99} aria-valuenow={value} aria-label={t(`raceMode.ratings.${key}`)}>
                    <div className={`h-full rounded-full ${ratingBarColour(value)}`} style={{ width: `${Math.max(6, Math.min(100, pct))}%` }} />
                  </div>
                  <span className="w-7 shrink-0 text-right text-[13px] font-semibold tabular-nums">{value}</span>
                </div>
              )
            })}
          </div>
        </section>
      )}

      <RiderRaceHistory fiche={fiche} raceHref={raceHref} />

      {/* Teammates */}
      {fiche.teammates.length > 0 && (
        <section className={`${CARD} p-4`}>
          <h3 className="font-display text-[18px] font-semibold">{t('raceMode.ucr.teammatesTitle')}</h3>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {fiche.teammates.map(renderTeammate)}
          </div>
        </section>
      )}
    </div>
  )
}

export function RiderRaceHistory({ fiche, raceHref }: {
  fiche: Pick<RiderFiche, 'history' | 'countedRaceIds' | 'isUser'>
  raceHref?: (clientId: string) => string
}) {
  const { t } = useTranslation()
  return (
    <section className={`${CARD} p-4`}>
      <h3 className="font-display text-[18px] font-semibold">{t('raceMode.ucr.seasonHistory')}</h3>
      {fiche.history.length === 0 ? (
        <p className="mt-2 rounded-lg border border-dashed border-border-strong px-3 py-3 text-[14px] text-text-muted">
          {t('raceMode.ucr.noHistory')}
        </p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2" data-testid="fiche-history">
          {fiche.history.map((h) => {
            const inner = (
              <>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-[14px] font-semibold text-text-main">{h.raceName}</span>
                    {h.source === 'calendar' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium text-text-muted">
                        <Calendar size={10} aria-hidden="true" />
                        {t('raceMode.ucr.calendarSource')}
                      </span>
                    ) : (
                      <DifficultyChip difficulty={h.difficulty} />
                    )}
                    {!h.done && (
                      <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
                        {t('raceMode.ucr.inProgress')} ({h.stagesDone}/{h.stagesTotal})
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] text-text-muted tabular-nums">
                    <span>{new Date(h.dateMs).toLocaleDateString()}</span>
                    {h.stageWins > 0 && (
                      <span className="inline-flex items-center gap-1 text-text-main">
                        <Trophy size={11} aria-hidden="true" />
                        {t('raceMode.ucr.winsShort', { count: h.stageWins })}
                      </span>
                    )}
                    {!fiche.isUser && h.source === 'user' && h.userPlace > 0 && (
                      <span>{t('raceMode.ucr.youPlaced', { pos: h.userPlace })}</span>
                    )}
                    {h.jerseys.length > 0 && (
                      <span className="inline-flex items-center gap-1">
                        {h.jerseys.map((j) => <JerseyBadge key={j} jersey={j} size={14} />)}
                      </span>
                    )}
                  </div>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <p className="font-display text-[20px] font-semibold leading-none text-text-main">
                    {h.finished && h.position > 0 ? `${h.position}/${h.fieldSize}` : t('raceMode.dnf')}
                  </p>
                  <p className={`mt-0.5 text-[12px] font-semibold ${fiche.countedRaceIds.includes(h.clientId) ? 'text-accent' : 'text-text-muted'}`}>
                    {fiche.countedRaceIds.includes(h.clientId) ? '✓ ' : ''}{t('raceMode.ucr.ptsShort', { pts: h.points })}
                  </p>
                </div>
                {raceHref && h.source === 'user' && <ChevronRight size={16} className="shrink-0 text-text-muted" aria-hidden="true" />}
              </>
            )
            const cls = 'flex min-h-12 items-center gap-3 rounded-lg border border-border bg-bg-sunken/60 px-3 py-2 text-left hover:border-border-strong hover:bg-bg-sunken focus-visible:outline-2 focus-visible:outline-accent'
            return (
              <li key={h.clientId}>
                {raceHref && h.source === 'user' ? (
                  <a href={raceHref(h.clientId)} className={cls}>{inner}</a>
                ) : (
                  <div className={cls}>{inner}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

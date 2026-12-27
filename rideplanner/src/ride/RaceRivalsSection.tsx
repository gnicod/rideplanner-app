import { ChevronRight, Flame, Trophy } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { JerseyBadge } from '../components/race-mode/JerseyBadge'
import { KitDot } from '../components/race-mode/StandingsTable'
import type { Jersey } from '../lib/race/jerseys'
import { nationalityInfo } from '../lib/race/season-roster'
import type { UcrRiderStandingRow, UcrSeasonSummary } from '../lib/race/ucr'
import { hrefFor } from './use-hash-route'
import { BUTTON_SECONDARY, CARD, EMPTY, H2, LABEL } from './ride-ui'

function RivalCard({ r, hasH2h }: { r: UcrRiderStandingRow; hasH2h: boolean }) {
  const { t } = useTranslation()
  const nat = nationalityInfo(r.nationality)
  const total = r.h2h.userAhead + r.h2h.botAhead
  const youPct = total > 0 ? Math.round((r.h2h.userAhead / total) * 100) : 50
  return (
    <article className={`${CARD} flex min-w-0 flex-col gap-3 p-4`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <KitDot colour={r.colour} />
          <div className="min-w-0">
            <h3 className="flex items-center gap-1.5 text-[15px] font-bold text-text-main">
              <span className="truncate">{r.name}</span>
              <span className="shrink-0 text-[12px]" aria-hidden="true">{nat.flag}</span>
            </h3>
            <p className="truncate text-[12px] text-text-muted tabular-nums">
              UCR {r.points ? `#${r.rank}` : '—'} · {r.points} pts · {t(`raceMode.personality.${r.personality}`)} · {r.teamCode}
            </p>
          </div>
        </div>
        {r.form.hotStreak ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
            <Flame size={11} aria-hidden="true" />
            {t('raceMode.ucr.hotStreak')}
          </span>
        ) : r.form.state === 'peaking' ? (
          <span className="shrink-0 rounded-full bg-[#3ccf6e]/20 px-2 py-0.5 text-[11px] font-semibold text-[#3ccf6e]">
            {t('raceMode.ucr.formPeaking')}
          </span>
        ) : null}
      </div>

      <div className="flex items-center gap-3 rounded-lg bg-bg-sunken px-3 py-2.5">
        <div className="min-w-0 flex-1">
          {hasH2h ? (
            <>
              <span className="block text-[11px] font-medium text-text-muted">
                {t('rideApp.raceHub.sharedRaces', { count: total })}
              </span>
              <div className="mt-1 flex items-center gap-2 text-[13px] font-bold tabular-nums">
                <span className={r.h2h.userAhead >= r.h2h.botAhead ? 'text-accent' : 'text-text-main'}>
                  {t('raceMode.you')} {r.h2h.userAhead}
                </span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                  <span className="block h-full rounded-full bg-accent" style={{ width: `${youPct}%` }} />
                </span>
                <span className="text-text-main">{r.h2h.botAhead}</span>
              </div>
            </>
          ) : (
            <span className="text-[12px] text-text-muted tabular-nums">
              {r.wins} {t('raceMode.ucr.wins', { count: r.wins }).toLowerCase()} · {r.podiums} {t('raceMode.ucr.podiums', { count: r.podiums }).toLowerCase()} · {t('raceMode.ratings.overall')} {r.ratings.overall}
            </span>
          )}
        </div>
        <a
          href={hrefFor({ name: 'ucrRider', id: r.rosterId })}
          className={`${BUTTON_SECONDARY} shrink-0 min-h-9 px-3 text-[13px]`}
        >
          {t('rideApp.raceHub.riderProfile')} <ChevronRight size={14} aria-hidden="true" />
        </a>
      </div>
    </article>
  )
}

export default function RaceRivalsSection({ ucr, palmares }: { ucr: UcrSeasonSummary; palmares: boolean }) {
  const { t } = useTranslation()
  const user = ucr.user
  const allJerseys: Array<{ jersey: Jersey; count: number }> = user
    ? [
        { jersey: 'yellow', count: user.jerseys.yellow },
        { jersey: 'green', count: user.jerseys.green },
        { jersey: 'polka', count: user.jerseys.polka },
        { jersey: 'white', count: user.jerseys.white },
      ]
    : []
  const jerseys = allJerseys.filter((j) => j.count > 0)

  const rivals = ucr.riders
    .filter((r) => !r.isUser && r.h2h.userAhead + r.h2h.botAhead > 0)
    .sort((a, b) => (b.h2h.userAhead + b.h2h.botAhead) - (a.h2h.userAhead + a.h2h.botAhead) || a.rank - b.rank)
    .slice(0, 8)

  const totalYou = rivals.reduce((s, r) => s + r.h2h.userAhead, 0)
  const totalBot = rivals.reduce((s, r) => s + r.h2h.botAhead, 0)
  const winRate = totalYou + totalBot > 0 ? Math.round((totalYou / (totalYou + totalBot)) * 100) : null

  const contenders = ucr.riders.filter((r) => !r.isUser).slice(0, 6)

  return (
    <section aria-label={t(palmares ? 'rideApp.raceNav.palmares' : 'rideApp.raceNav.rivals')}
      data-testid={palmares ? 'race-palmares-section' : 'race-rivals-section'}>
      {palmares && user && (
        <div className={`${CARD} mb-4 p-4`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className={H2}>{t('rideApp.raceNav.palmares')}</h2>
            {jerseys.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {jerseys.map(({ jersey, count }) => (
                  <span key={jersey} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-bg-sunken px-2.5 py-1 text-[13px] font-semibold tabular-nums">
                    <JerseyBadge jersey={jersey} size={16} />
                    ×{count}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl bg-bg-sunken p-3">
              <span className={LABEL}>{t('raceMode.ucr.races')}</span>
              <p className="font-display text-[24px] font-bold leading-tight tabular-nums">{user.races}</p>
              <span className="text-[12px] text-text-muted tabular-nums">{user.raceDays} {t('raceMode.ucr.raceDays', { count: user.raceDays }).toLowerCase()}</span>
            </div>
            <div className="rounded-xl bg-bg-sunken p-3">
              <span className={LABEL}>{t('raceMode.ucr.wins')}</span>
              <p className="font-display text-[24px] font-bold leading-tight tabular-nums">{user.wins}</p>
              <span className="text-[12px] text-text-muted tabular-nums">{user.stageWins} {t('raceMode.ucr.stageWins', { count: user.stageWins }).toLowerCase()}</span>
            </div>
            <div className="rounded-xl bg-bg-sunken p-3">
              <span className={LABEL}>{t('raceMode.ucr.podiums')}</span>
              <p className="font-display text-[24px] font-bold leading-tight tabular-nums">{user.podiums}</p>
              <span className="text-[12px] text-text-muted tabular-nums">{user.top10s} {t('raceMode.ucr.top10s', { count: user.top10s }).toLowerCase()}</span>
            </div>
            <div className="rounded-xl bg-bg-sunken p-3">
              <span className={LABEL}>{t('rideApp.raceHub.h2hWinRate')}</span>
              <p className={`font-display text-[24px] font-bold leading-tight tabular-nums ${winRate !== null ? 'text-accent' : 'text-text-muted'}`}>
                {winRate !== null ? `${winRate}%` : '—'}
              </p>
              <span className="text-[12px] text-text-muted tabular-nums">{totalYou + totalBot > 0 ? `${totalYou}–${totalBot}` : t('raceMode.ucr.h2h')}</span>
            </div>
          </div>
        </div>
      )}

      {/* Rivals or contenders */}
      {!palmares && (rivals.length > 0 ? (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className={H2}>{t('rideApp.raceHub.yourTopRivals')}</h2>
            <span className={LABEL}>{t('rideApp.raceHub.sortedByShared')}</span>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {rivals.map((r) => <RivalCard key={r.rosterId} r={r} hasH2h />)}
          </div>
        </>
      ) : (
        <>
          <div className={`${EMPTY} mt-5`}>
            <Trophy size={20} className="mt-0.5 shrink-0 text-text-muted" aria-hidden="true" />
            <p className="text-[14px] text-text-main">{t('rideApp.raceHub.noRivalsYet')}</p>
          </div>
          <h2 className={`mt-6 ${H2}`}>{t('rideApp.raceHub.contendersToWatch')}</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {contenders.map((r) => <RivalCard key={r.rosterId} r={r} hasH2h={false} />)}
          </div>
        </>
      ))}
    </section>
  )
}

import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { StageRaceState } from '../../lib/race/stage'
import { nationalityInfo, normalizeRosterId, USER_ROSTER_ID } from '../../lib/race/season-roster'
import type { UcrSeasonSummary } from '../../lib/race/ucr'
import { SEGMENT, SEGMENT_TRACK } from '../ui/styles'
import { KitDot, YOU_ROW } from './StandingsTable'

type View = 'favourites' | 'teams'

/**
 * Startlist / Peloton tab inside RacePage: lists every rider starting the race,
 * sorted either by UCR rank/favourites or grouped by team, with links to each fiche.
 */
export function RaceStartlist({
  state,
  ucr,
  riderHref,
}: {
  state: StageRaceState
  ucr: UcrSeasonSummary | null
  riderHref: (rosterId: string) => string
}) {
  const { t } = useTranslation()
  const [view, setView] = useState<View>('favourites')

  const teamById = new Map(state.field.teams.map((tm) => [tm.id, tm]))
  const ucrById = new Map(ucr ? ucr.riders.map((r) => [r.rosterId, r]) : [])

  const starters = state.field.riders.map((p) => {
    const team = teamById.get(p.team)
    const rosterId = p.isUser ? USER_ROSTER_ID : p.rosterId ? normalizeRosterId(p.rosterId) : undefined
    const standing = rosterId ? ucrById.get(rosterId) : undefined
    return {
      rider: p,
      rosterId,
      teamName: team?.name ?? '',
      colour: team?.kit.primary ?? '#888888',
      rank: standing?.points ? standing.rank : null,
      points: standing?.points ?? 0,
      hotStreak: standing?.form.hotStreak ?? false,
      peaking: standing?.form.state === 'peaking',
    }
  })

  const favourites = starters.slice().sort((a, b) => {
    if (a.points !== b.points) return b.points - a.points
    if (a.rank !== null && b.rank !== null && a.rank !== b.rank) return a.rank - b.rank
    if (a.rider.role === 'leader' && b.rider.role !== 'leader') return -1
    if (b.rider.role === 'leader' && a.rider.role !== 'leader') return 1
    return a.rider.id - b.rider.id
  })

  const teams = state.field.teams.map((team) => ({
    team,
    members: starters
      .filter((s) => s.rider.team === team.id)
      .sort((a, b) => (a.rider.role === 'leader' ? -1 : b.rider.role === 'leader' ? 1 : (a.rank ?? 999) - (b.rank ?? 999))),
  }))

  const renderRow = (s: (typeof starters)[number], showTeam: boolean) => {
    const nat = nationalityInfo(s.rider.nationality)
    const label = s.rider.isUser ? t('raceMode.you') : s.rider.name
    const inner = (
      <>
        <span className="w-9 shrink-0 text-left text-[13px] font-semibold text-text-muted tabular-nums">
          {s.rank !== null ? `#${s.rank}` : '—'}
        </span>
        <KitDot colour={s.colour} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="truncate text-[14px] font-semibold text-text-main">{label}</span>
            {!s.rider.isUser && <span className="text-[12px]" aria-hidden="true">{nat.flag}</span>}
            {s.rider.rival && (
              <span className="rounded-full bg-danger/20 px-1.5 py-0.5 text-[11px] font-semibold text-danger">
                {t('raceMode.rivalTag')}
              </span>
            )}
            {!s.rider.isUser && s.rider.role === 'leader' && (
              <span className="rounded-full bg-accent-soft px-1.5 py-0.5 text-[11px] font-semibold text-accent">
                {t('raceMode.leaderTag')}
              </span>
            )}
            {!s.rider.isUser && s.hotStreak && (
              <span className="rounded-full bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                {t('raceMode.ucr.hotStreak')}
              </span>
            )}
            {!s.rider.isUser && !s.hotStreak && s.peaking && (
              <span className="rounded-full bg-[#3ccf6e]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#3ccf6e]">
                {t('raceMode.ucr.formPeaking')}
              </span>
            )}
          </span>
          <span className="block truncate text-[12px] text-text-muted">
            {t(`raceMode.personality.${s.rider.personality}`)}
            {showTeam && s.teamName ? ` · ${s.teamName}` : ''}
          </span>
        </span>
        <span className="shrink-0 text-right text-[13px] font-semibold text-text-muted tabular-nums">
          {t('raceMode.ucr.ptsShort', { pts: s.points })}
        </span>
        {s.rosterId && <ChevronRight size={16} className="shrink-0 text-text-muted" aria-hidden="true" />}
      </>
    )
    const baseCls = `flex min-h-12 items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors ${
      s.rider.isUser
        ? `border-course/40 ${YOU_ROW}`
        : 'border-border bg-bg-card hover:border-border-strong hover:bg-bg-sunken'
    }`
    return (
      <li key={s.rider.id}>
        {s.rosterId ? (
          <a href={riderHref(s.rosterId)} className={`${baseCls} focus-visible:outline-2 focus-visible:outline-accent`}>
            {inner}
          </a>
        ) : (
          <div className={baseCls}>{inner}</div>
        )}
      </li>
    )
  }

  return (
    <div data-testid="race-startlist">
      <div role="group" aria-label={t('raceMode.pelotonTab')} className={`${SEGMENT_TRACK} mb-3 inline-grid w-full grid-cols-2 sm:w-auto`}>
        {(['favourites', 'teams'] as const).map((k) => (
          <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className={`${SEGMENT} px-4 text-sm`}>
            {t(k === 'favourites' ? 'raceMode.favouritesView' : 'raceMode.teamsView')}
          </button>
        ))}
      </div>

      {view === 'favourites' ? (
        <ul className="flex flex-col gap-1.5">
          {favourites.map((s) => renderRow(s, true))}
        </ul>
      ) : (
        <div className="flex flex-col gap-4">
          {teams.map(({ team, members }) => (
            <section key={team.id}>
              <h3 className="mb-1.5 flex items-center gap-2 text-[14px] font-semibold text-text-main">
                <KitDot colour={team.kit.primary} />
                {team.name}
              </h3>
              <ul className="flex flex-col gap-1.5">
                {members.map((m) => renderRow(m, false))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}

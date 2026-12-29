import { Rainbow, TitleHistory, NationalHonours } from './WorldChampionships'
import { nationalChampionships } from '../lib/race/nationals'
import { championships } from '../lib/race/championships'
import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Search, Trophy } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { registerRaceStrings } from '../components/race-mode/strings'
import { KitDot, TH, YOU_ROW } from '../components/race-mode/StandingsTable'
import { FIELD, SEGMENT, SEGMENT_TRACK } from '../components/ui/styles'
import { PERSONALITIES, type Personality } from '../lib/race/riders'
import { nationalityInfo, USER_ROSTER_ID } from '../lib/race/season-roster'
import {
  computeUcrStandings, riderRaceHistory, UCR_RESULT_LIMIT,
} from '../lib/race/ucr'
import { localRaces, type LocalRace } from '../lib/race/race-local'
import { RiderRaceHistory } from '../components/race-mode/RiderFicheView'
import RaceRivalsSection from './RaceRivalsSection'
import { hrefFor } from './use-hash-route'
import { CARD, CARD_LINK, EMPTY, HINT, LABEL } from './ride-ui'

const boards = [
  ['ucr', 'raceMode.ucr.ridersTab'],
  ['ucrTeams', 'raceMode.ucr.teamsTab'],
  ['rivals', 'rideApp.raceNav.rivals'],
  ['palmares', 'rideApp.raceNav.palmares'],
] as const
type BoardTab = (typeof boards)[number][0]
type Filter = 'all' | 'raced' | Personality

export default function UcrSection({ board }: { board: BoardTab }) {
  registerRaceStrings()
  const { t } = useTranslation()
  const [races, setRaces] = useState<LocalRace[] | null>(null)
  const summary = useMemo(() => races && computeUcrStandings(races, { userName: t('raceMode.you') }), [races, t])
  const champions = useMemo(() => championships(races ?? []), [races])
  const national = useMemo(() => nationalChampionships(races ?? []).allTitles, [races])
  const user = summary?.user
  const history = useMemo(() => user && races ? riderRaceHistory(user, races) : [], [user, races])
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [expandedTeam, setExpandedTeam] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    void localRaces().then((items) => {
      if (live) setRaces(items)
    })
    return () => { live = false }
  }, [])

  const filteredRiders = useMemo(() => {
    if (!summary) return []
    const q = query.trim().toLowerCase()
    return summary.riders.filter((r) => {
      if (filter === 'raced' && r.races === 0) return false
      if (filter !== 'all' && filter !== 'raced' && (r.isUser || r.personality !== filter)) return false
      if (!q) return true
      return (
        r.name.toLowerCase().includes(q) ||
        r.teamName.toLowerCase().includes(q) ||
        r.teamCode.toLowerCase().includes(q)
      )
    })
  }, [summary, filter, query])

  const ridersById = useMemo(
    () => new Map(summary ? summary.riders.map((r) => [r.rosterId, r]) : []),
    [summary],
  )

  return (
    <section aria-label={t('rideApp.ucrTab')} data-testid="ucr-section">
      {/* Pinned user standing card */}
      {summary?.user && (
        <a
          href={hrefFor({ name: 'ucrRider', id: USER_ROSTER_ID })}
          className={`${CARD_LINK} mb-4`}
          data-testid="ucr-your-card"
        >
          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-5 gap-y-2">
            <span className="flex shrink-0 flex-col">
              <span className={LABEL}>{t('raceMode.ucr.yourStanding')}</span>
              <span className="font-display text-[28px] font-bold leading-none tabular-nums">
                {summary.user.points ? `#${summary.user.rank}` : '—'}
                <span className="text-[14px] font-medium text-text-muted"> / {summary.riders.length}</span>
              </span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold text-accent tabular-nums">
                {t('raceMode.ucr.ptsShort', { pts: summary.user.points })}
              </span>
              <span className="block text-[12px] text-text-muted tabular-nums">
                {summary.user.races} {t('raceMode.ucr.races', { count: summary.user.races }).toLowerCase()} · {summary.user.wins} {t('raceMode.ucr.wins', { count: summary.user.wins }).toLowerCase()} · {summary.user.podiums} {t('raceMode.ucr.podiums', { count: summary.user.podiums }).toLowerCase()}
              </span>
            </span>
            <span className="text-sm text-text-muted tabular-nums">
              {t('raceMode.ucr.bestTen')} <strong className="text-text-main">{summary.user.countedRaceIds.length}/{UCR_RESULT_LIMIT}</strong>
            </span>
          </span>
          <span className="hidden shrink-0 text-[13px] font-semibold text-accent sm:inline">{t('raceMode.ucr.yourFiche')}</span>
          <ChevronRight size={20} className="shrink-0 text-text-muted" aria-hidden="true" />
        </a>
      )}

      <nav aria-label={t('raceMode.ucr.title')} className={`${SEGMENT_TRACK} mb-4 grid grid-cols-2 sm:inline-grid sm:grid-cols-4`}>
        {boards.map(([page, label]) => (
          <a key={page} href={hrefFor({ name: 'home', page })} aria-current={page === board ? 'page' : undefined}
            className={`${SEGMENT} grid min-h-11 place-items-center px-3 text-center text-sm`}>
            {t(label)}
          </a>
        ))}
      </nav>

      {(board === 'ucr' || board === 'ucrTeams') && summary && summary.racesCounted === 0 && (
        <div className={`${EMPTY} mb-4`}>
          <Trophy size={22} className="mt-0.5 shrink-0 text-text-muted" aria-hidden="true" />
          <div>
            <p className="text-[15px] font-semibold text-text-main">{t('raceMode.ucr.noRacesYet')}</p>
            <p className="mt-0.5 text-[14px] text-text-muted">{t('raceMode.ucr.emptyHint')}</p>
          </div>
        </div>
      )}

      {board === 'ucr' && (
        <>
          {/* Search & specialty filter chips */}
          <div className="mb-3 flex flex-col gap-2.5">
            <label className="relative block">
              <span className="sr-only">{t('raceMode.ucr.searchPlaceholder')}</span>
              <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-muted" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('raceMode.ucr.searchPlaceholder')}
                className={`${FIELD} pl-9`}
                data-testid="ucr-search"
              />
            </label>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('raceMode.ucr.scouting')}>
              {(['all', 'raced', ...PERSONALITIES] as const).map((f) => {
                const label = f === 'all'
                  ? t('raceMode.ucr.filterAll')
                  : f === 'raced'
                    ? t('raceMode.ucr.filterRaced')
                    : t(`raceMode.personality.${f}`)
                return (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={filter === f}
                    onClick={() => setFilter(f)}
                    className="min-h-9 rounded-full border border-border px-3 text-[13px] font-semibold text-text-muted hover:border-border-strong hover:text-text-main aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    {label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Riders table */}
          <div className={`${CARD} overflow-hidden`}>
            <table className="w-full table-fixed text-[14px] tabular-nums" data-testid="ucr-riders-table">
              <thead>
                <tr className="border-b border-border-strong bg-bg-sunken/50">
                  <th className={`${TH} w-11 text-left`}>{t('raceMode.posCol')}</th>
                  <th className={`${TH} text-left`}>{t('raceMode.riderCol')}</th>
                  <th className={`${TH} hidden w-40 text-left sm:table-cell`}>{t('raceMode.ucr.teamsTab')}</th>
                  <th className={`${TH} hidden w-14 text-right sm:table-cell`}>{t('raceMode.ucr.wins')}</th>
                  <th className={`${TH} w-20 text-right`}>{t('raceMode.ptsCol')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredRiders.map((r) => {
                  const nat = nationalityInfo(r.nationality)
                  const nationalRoad = national.find(c => c.nation === nat.code && c.discipline === 'road')
                  const nationalTT = national.find(c => c.nation === nat.code && c.discipline === 'itt')
                  return (
                    <tr
                      key={r.rosterId}
                      data-testid={r.isUser ? 'ucr-row-you' : 'ucr-row'}
                      className={r.isUser ? YOU_ROW : 'border-b border-border last:border-b-0 hover:bg-bg-sunken/50'}
                    >
                      <td className="px-2 py-2.5 text-text-muted">{r.points ? r.rank : '—'}</td>
                      <td className="px-2 py-2.5">
                        <a
                          href={hrefFor({ name: 'ucrRider', id: r.rosterId })}
                          className="flex min-w-0 items-center gap-2 rounded focus-visible:outline-2 focus-visible:outline-accent"
                        >
                          <KitDot colour={r.colour} />
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate font-semibold text-text-main hover:text-accent">
                                {r.isUser ? t('raceMode.you') : r.name}
                                {champions.road?.winner === r.rosterId ? <><Rainbow size={20}/> RR</> :
                                  nationalRoad?.winner === r.rosterId && <><Rainbow size={20} nation={nat.code}/> RR</>}
                                {champions.itt?.winner === r.rosterId ? <><Rainbow size={20}/> TT</> :
                                  nationalTT?.winner === r.rosterId && <><Rainbow size={20} nation={nat.code}/> TT</>}
                              </span>
                              <span className="shrink-0 text-[12px]" aria-hidden="true">{nat.flag}</span>
                              {!r.isUser && r.form.hotStreak && (
                                <span className="shrink-0 rounded-full bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                                  {t('raceMode.ucr.hotStreak')}
                                </span>
                              )}
                              {!r.isUser && !r.form.hotStreak && r.form.state === 'peaking' && (
                                <span className="shrink-0 rounded-full bg-[#3ccf6e]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#3ccf6e]">
                                  {t('raceMode.ucr.formPeaking')}
                                </span>
                              )}
                            </span>
                            <span className="block truncate text-[12px] text-text-muted">
                              {t(`raceMode.personality.${r.personality}`)}
                              <span className="sm:hidden"> · {r.teamCode}</span>
                            </span>
                          </span>
                        </a>
                      </td>
                      <td className="hidden px-2 py-2.5 text-[13px] text-text-muted sm:table-cell">
                        <span className="block truncate">{r.teamName}</span>
                      </td>
                      <td className="hidden px-2 py-2.5 text-right text-text-muted sm:table-cell">
                        {r.wins || r.stageWins ? `${r.wins}${r.stageWins ? ` (+${r.stageWins})` : ''}` : '—'}
                      </td>
                      <td className={`px-2 py-2.5 text-right font-semibold ${r.points > 0 ? 'text-text-main' : 'text-text-muted'}`}>
                        {r.points}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {board === 'ucrTeams' && (
        /* Teams classification */
        <ul className="flex flex-col gap-2" data-testid="ucr-teams-list">
          {(summary?.teams ?? []).map((team) => {
            const nat = nationalityInfo(team.nationality)
            const isOpen = expandedTeam === team.teamId
            const squad = team.riderIds
              .map((id) => ridersById.get(id))
              .filter((r): r is NonNullable<typeof r> => !!r)
              .sort((a, b) => a.rank - b.rank)
            return (
              <li key={team.teamId} className={`${CARD} overflow-hidden`}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setExpandedTeam(isOpen ? null : team.teamId)}
                  className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:bg-bg-sunken/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                >
                  <span className="w-7 shrink-0 font-display text-[20px] font-semibold text-text-muted tabular-nums">
                    {team.points ? team.rank : '—'}
                  </span>
                  <KitDot colour={team.kit.primary} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-[15px] font-semibold text-text-main">{team.name}</span>
                      <span className="text-[12px] text-text-muted">({team.code})</span>
                      <span className="text-[12px]" aria-hidden="true">{nat.flag}</span>
                    </span>
                    <span className="block truncate text-[12px] text-text-muted tabular-nums">
                      {team.wins} {t('raceMode.ucr.wins', { count: team.wins }).toLowerCase()} · {team.podiums} {t('raceMode.ucr.podiums', { count: team.podiums }).toLowerCase()}
                      {team.topRiderName ? ` · ${team.topRiderName}` : ''}
                    </span>
                  </span>
                  <span className="shrink-0 font-display text-[22px] font-semibold tabular-nums">
                    {team.points}
                  </span>
                  <ChevronDown size={18} className={`shrink-0 text-text-muted transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>
                {isOpen && (
                  <ul className="border-t border-border bg-bg-sunken/40 p-2 flex flex-col gap-1">
                    {squad.map((m) => {
                      const mNat = nationalityInfo(m.nationality)
                      return (
                        <li key={m.rosterId}>
                          <a
                            href={hrefFor({ name: 'ucrRider', id: m.rosterId })}
                            className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 py-1.5 hover:bg-bg-card focus-visible:outline-2 focus-visible:outline-accent"
                          >
                            <span className="w-8 shrink-0 text-[12px] text-text-muted tabular-nums">{m.points ? `#${m.rank}` : '—'}</span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5">
                                <span className="truncate text-[14px] font-medium text-text-main">{m.name}</span>
                                <span className="text-[12px]" aria-hidden="true">{mNat.flag}</span>
                              </span>
                              <span className="block truncate text-[12px] text-text-muted">
                                {t(`raceMode.personality.${m.personality}`)} · {t(`raceMode.role.${m.role}`)}
                              </span>
                            </span>
                            <span className="shrink-0 text-[13px] font-semibold text-text-muted tabular-nums">
                              {t('raceMode.ucr.ptsShort', { pts: m.points })}
                            </span>
                            <ChevronRight size={15} className="shrink-0 text-text-muted" aria-hidden="true" />
                          </a>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {board === 'palmares' && <><TitleHistory id="user"/><NationalHonours/></>}
      {summary && (board === 'rivals' || board === 'palmares') && (
        <RaceRivalsSection ucr={summary} palmares={board === 'palmares'} />
      )}
      {user && board === 'palmares' && (
        <RiderRaceHistory fiche={{ history, countedRaceIds: user.countedRaceIds, isUser: true }}
          raceHref={id => hrefFor({ name: 'race', id })} />
      )}

      {/* Collapsible scoring rules */}
      <details className={`${CARD} mt-5 px-4 py-3 text-[14px] text-text-muted`}>
        <summary className="cursor-pointer font-semibold text-text-main focus-visible:outline-2 focus-visible:outline-accent">
          {t('raceMode.ucr.scoringTitle')}
        </summary>
        <p className={`${HINT} mt-2`}>{t('raceMode.ucr.bestHint')}</p>
        <p className="mt-2 leading-relaxed">{t('raceMode.ucr.scoringBody')}</p>
      </details>
    </section>
  )
}

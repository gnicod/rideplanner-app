import type { JerseyPalette } from '../../lib/race/jerseys'
import { useTranslation } from 'react-i18next'
import { standingRows, type StandingKind } from '../../lib/race/stage-race'
import type { StageRaceState } from '../../lib/race/stage'
import { finishRows } from './finish-rows'
import { JerseyBadge } from './JerseyBadge'

/** Header cells: sentence case, muted, never uppercase tracked (design principle 23) */
export const TH = 'px-2 py-2 text-[12px] font-medium text-text-muted'
/** The user's row: a course-magenta tint and edge (magenta = you), bold */
export const YOU_ROW = 'bg-course/15 font-semibold [&>td:first-child]:shadow-[inset_3px_0_0_var(--color-course)]'

/** A team kit dot that stays visible on the dark page (black kits get a light ring) */
export function KitDot({ colour }: { colour: string }) {
  return <span className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-text-muted/60" style={{ background: colour }} aria-hidden="true" />
}

/**
 * One classification of a stage race (the race page's GC, Points, KOM and Young tabs in the
 * Ride app, A3): every rider in order, the leader's jersey, the user's row highlighted. Above
 * the table, your place and gap to the jersey, so a rider 17th of 40 doesn't scroll to find it
 */
export function StandingsTable({
  palette,
  broadcast = false,
  state,
  kind,
  onSelectRider,
  riderHref,
}: {
  palette?: JerseyPalette
  broadcast?: boolean
  state: StageRaceState
  kind: StandingKind
  onSelectRider?: (rosterId: string) => void
  riderHref?: (rosterId: string) => string
}) {
  const { t } = useTranslation()
  const rows = standingRows(state, kind)
  const timed = kind === 'gc' || kind === 'young'
  const me = rows.find((r) => r.isUser)
  const scoreless = !timed && rows.every((r) => r.value === '0')
  if (rows.length === 0 || scoreless) return <p className="rounded-xl border border-dashed border-border-strong px-4 py-4 text-[15px] text-text-muted" data-testid={`standings-${kind}-empty`}>{t('raceMode.noScore')}</p>
  return (
    <div data-testid={`standings-${kind}`}>
      {me && (
        <div className={broadcast ? 'flex items-center justify-between gap-2 px-2 pt-2' : 'mb-3 flex items-center gap-4 rounded-xl border border-border bg-bg-card px-4 py-3'}>
          <span className={broadcast ? 'flex items-baseline gap-2' : 'flex flex-col'}>
            <span className="text-[12px] font-medium text-text-muted">{t('raceMode.yourPlaceLabel')}</span>
            <span className={broadcast ? 'text-[#ffdc36] font-semibold tabular-nums' : 'font-display text-[28px] font-semibold leading-none tabular-nums'}>{me.position}<span className="text-[15px] font-medium text-text-muted"> / {rows.length}</span></span>
          </span>
          {timed
            ? me.position === 1 ? <p className="flex-1 text-right text-[15px] font-semibold">{t('raceMode.leading')}</p> : <p className="flex-1 text-right text-[15px] font-semibold tabular-nums" data-testid="standings-your-gap">{t('raceMode.toJersey', { gap: me.value.replace('+', '') })}</p>
            : <p className="flex-1 text-right text-[15px] font-semibold tabular-nums">{t('raceMode.ptsValue', { pts: me.value })}</p>}
        </div>
      )}
      <table className="w-full table-fixed text-[15px] tabular-nums">
        <thead>
          <tr className="border-b border-border-strong">
            <th className={`${TH} w-10 text-left`}>{t('raceMode.posCol')}</th>
            <th className={`${TH} text-left`}>{t('raceMode.riderCol')}</th>
            <th className={`${TH} w-24 text-right`}>{timed ? t('raceMode.timeCol') : t('raceMode.ptsCol')}</th>
          </tr>
        </thead>
        <tbody>
          {(broadcast ? finishRows(rows) : rows).map((r) => (
            <tr key={r.id} data-testid={r.isUser ? 'standing-you' : 'standing-row'} className={r.isUser ? YOU_ROW : 'border-b border-border'}>
              <td className="px-2 py-2.5 text-text-muted">{r.position}</td>
              <td className="px-2 py-2.5">
                <span className="flex min-w-0 items-center gap-2">
                  {r.jersey ? <JerseyBadge palette={palette} jersey={r.jersey} /> : <span className="grid w-[18px] shrink-0 place-items-center"><KitDot colour={r.colour} /></span>}
                  {r.rosterId && riderHref ? (
                    <a href={riderHref(r.rosterId)} className="min-w-0 truncate rounded hover:text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent">
                      {r.isUser ? t('raceMode.you') : r.name}
                    </a>
                  ) : r.rosterId && onSelectRider ? (
                    <button type="button" onClick={() => onSelectRider(r.rosterId!)} className="min-w-0 truncate rounded text-left hover:text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent">
                      {r.isUser ? t('raceMode.you') : r.name}
                    </button>
                  ) : (
                    <span className="min-w-0 truncate">{r.isUser ? t('raceMode.you') : r.name}</span>
                  )}
                </span>
              </td>
              <td className={`px-2 py-2.5 text-right ${r.position === 1 ? 'font-semibold' : ''}`}>{r.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

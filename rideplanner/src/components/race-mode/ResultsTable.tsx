import { useTranslation } from 'react-i18next'
import type { ResultLine } from '../../lib/race/race-view'
import { KitDot, TH, YOU_ROW } from './StandingsTable'

/**
 * A race's or a stage's results: order, gaps (same time for a group), points and KOM points, the
 * user's row highlighted. A time trial shows each rider's time at the checks instead of KOM points
 */
export function ResultsTable({
  lines,
  onSelectRider,
  riderHref,
}: {
  lines: ResultLine[]
  onSelectRider?: (rosterId: string) => void
  riderHref?: (rosterId: string) => string
}) {
  const { t } = useTranslation()
  const checks = lines.find((l) => l.splits)?.splits?.length ?? 0
  return (
    <table className="w-full table-fixed text-[15px] tabular-nums">
      <thead>
        <tr className="border-b border-border-strong">
          <th className={`${TH} w-10 text-left`}>{t('raceMode.posCol')}</th>
          <th className={`${TH} text-left`}>{t('raceMode.riderCol')}</th>
          <th className={`${TH} w-[4.75rem] text-right`}>{t('raceMode.gapCol')}</th>
          {Array.from({ length: checks }, (_, i) => <th key={i} className={`${TH} w-[4.25rem] text-right`}>{t('raceMode.checkCol', { n: i + 1 })}</th>)}
          <th className={`${TH} w-11 text-right`}>{t('raceMode.ptsCol')}</th>
          {checks === 0 && <th className={`${TH} w-12 text-right`}>{t('raceMode.komCol')}</th>}
        </tr>
      </thead>
      <tbody>
        {lines.map((l) => (
          <tr key={l.id} data-testid={l.isUser ? 'race-result-you' : 'race-result-row'} className={l.isUser ? YOU_ROW : 'border-b border-border'}>
            <td className="px-2 py-2.5 text-text-muted">{l.finished ? l.position : '–'}</td>
            <td className="px-2 py-2.5">
              <span className="flex min-w-0 items-center gap-2">
                <KitDot colour={l.colour} />
                {l.rosterId && riderHref ? (
                  <a href={riderHref(l.rosterId)} className="min-w-0 truncate rounded hover:text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent">
                    {l.isUser ? t('raceMode.you') : l.name}
                  </a>
                ) : l.rosterId && onSelectRider ? (
                  <button type="button" onClick={() => onSelectRider(l.rosterId!)} className="min-w-0 truncate rounded text-left hover:text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent">
                    {l.isUser ? t('raceMode.you') : l.name}
                  </button>
                ) : (
                  <span className="min-w-0 truncate">{l.isUser ? t('raceMode.you') : l.name}</span>
                )}
              </span>
            </td>
            <td className={`px-2 py-2.5 text-right ${l.finished && l.time ? 'font-semibold' : ''} ${l.finished && !l.time && l.gap === 's.t.' ? 'text-text-muted' : ''}`}>{l.finished ? (l.time || l.gap) : t('raceMode.dnf')}</td>
            {Array.from({ length: checks }, (_, i) => <td key={i} className="px-2 py-2.5 text-right text-text-muted" data-testid="race-result-split">{l.splits?.[i] ?? ''}</td>)}
            <td className="px-2 py-2.5 text-right">{l.points || ''}</td>
            {checks === 0 && <td className="px-2 py-2.5 text-right">{l.kom || ''}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

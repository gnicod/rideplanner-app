import { useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../../store/route-store'
import { useTeamPackStore, type TeamPackRow } from '../../store/team-pack-store'
import { useNow } from '../../hooks/use-forecast'
import { usePackCoverClimbs } from '../../hooks/use-pack-cover'
import { effectiveStart } from '../../lib/team-pack'
import { usableStart } from '../../lib/pack-forecast'
import { coverRows, coverTotals, formatKmTenths, km1, type CoverCol } from '../../lib/pack-cover'
import { riderFrom } from '../../lib/ride-time'
import { presetLabel } from '../../lib/preset-label'
import { formatPrintClock, formatPrintDateClock } from '../../lib/ride-eta'
import { GAIN_DEAD_BAND_M } from '../../lib/elevation-gain'
import { NoStartChip } from './NoStartChip'
import { PackCoverWeeks } from './PackCoverWeeks'

/** Printable width of A4 portrait with the roadbook's 8 mm margins, in mm */
const PAGE_WIDTH_MM = 194

/**
 * Print all's first page: the pack's stages in order, each with the km and D+ its own page
 * prints, its start ("NO START SET" when none is usable), its finish with no wind and the
 * last climb on a listed side. No max figures, no ratings: the stage pages carry the detail
 */
export function PackCoverSheet({ rows, team }: { rows: TeamPackRow[]; team: string }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const now = useNow()
  const currentUser = useRouteStore((s) => s.currentUser)
  const effort = useRouteStore((s) => s.rideEffort)
  const position = useRouteStore((s) => s.ridePosition)
  const savedAt = useTeamPackStore((s) => s.savedAt)
  const rider = useMemo(() => riderFrom(currentUser, { effort, position }), [currentUser, effort, position])
  const profiles = useMemo(() => rows.map((r) => r.data.elevationData), [rows])
  const climbs = usePackCoverClimbs(profiles)
  const pending = climbs.some((c) => c.status === 'loading')
  const stages = useMemo(
    () => rows.map((r) => ({ name: r.name, data: r.data, start: usableStart(effectiveStart(r), now) })),
    [rows, now],
  )
  const cover = useMemo(() => coverRows(stages, climbs, rider), [stages, climbs, rider])
  const totals = coverTotals(cover)
  const printedOn = new Date(now).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' })
  const savedOn = savedAt !== null
    ? `${new Date(savedAt).toLocaleDateString(lang, { day: 'numeric', month: 'short' })} ${formatPrintClock(new Date(savedAt))}`
    : null
  const colText = (col: CoverCol) => {
    if (col.kind === 'col') return t('cols.nameFrom', { name: col.name, place: col.place })
    return col.kind === 'none' ? '—' : t('packCover.colNotLoaded')
  }

  return (
    <div
      data-testid="pack-cover-sheet"
      style={{ width: `${PAGE_WIDTH_MM}mm` }}
      className="bg-paper text-ink text-[8pt] leading-snug font-sans [print-color-adjust:exact]"
    >
      {/* The cols load with the sheet: Print all waits for them (capped) before printing */}
      {pending && <span data-print-pending hidden />}
      <header className="border-b-2 border-ink pb-1.5 mb-3 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <div data-testid="pack-cover-eyebrow" className="text-[7.5pt] font-medium text-ink/80 truncate">
            {team ? t('roadbook.titleTeam', { team }) : t('roadbook.title')}
          </div>
          <h1 className="mt-0.5 font-display text-[19pt] font-bold leading-none truncate">{t('packCover.title')}</h1>
        </div>
        <span className="shrink-0 font-display text-[11pt] font-semibold whitespace-nowrap">{t('packCover.stages', { count: rows.length })}</span>
      </header>

      <table data-testid="pack-cover-table" className="w-full table-fixed border-collapse tabular-nums text-left">
        <colgroup>
          <col className="w-[12mm]" />
          <col />
          <col className="w-[15mm]" />
          <col className="w-[15mm]" />
          <col className="w-[40mm]" />
          <col className="w-[15mm]" />
          <col className="w-[52mm]" />
        </colgroup>
        <thead>
          <tr>
            <Th>{t('packCover.col.stage')}</Th>
            <Th>{t('packCover.col.name')}</Th>
            <Th right>{t('packCover.col.km')}</Th>
            <Th right>{t('packCover.col.gain')}</Th>
            <Th>{t('packCover.col.start')}</Th>
            <Th>{t('packCover.col.finish')}</Th>
            <Th>{t('packCover.col.lastCol')}</Th>
          </tr>
        </thead>
        <tbody>
          {cover.map((r) => (
            <tr key={r.n} data-testid="pack-cover-row" data-no-start={r.start === null || undefined} className="break-inside-avoid">
              <Td num bold>{r.n}</Td>
              <Td title={r.name}><span data-testid="pack-cover-name">{r.name}</span></Td>
              <Td num right><span data-testid="pack-cover-km">{km1(r.distance)}</span></Td>
              <Td num right><span data-testid="pack-cover-gain" data-no-data={r.gain === null || undefined}>{r.gain ?? '—'}</span></Td>
              <Td num>
                <span data-testid="pack-cover-start">
                  {r.start !== null
                    ? formatPrintDateClock(new Date(r.start), lang)
                    : <NoStartChip label={t('roadbook.noStartSet')} size="cell" testId="pack-cover-no-start" />}
                </span>
              </Td>
              <Td num><span data-testid="pack-cover-finish">{r.finish !== null ? formatPrintClock(new Date(r.finish)) : '—'}</span></Td>
              <Td title={colText(r.col)}>
                <span data-testid="pack-cover-col" data-col={r.col.kind} className={r.col.kind === 'unknown' ? 'italic' : undefined}>{colText(r.col)}</span>
              </Td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr data-testid="pack-cover-totals" className="border-t-2 border-ink">
            <td className="pt-1 pr-2 font-display text-[11pt] font-bold whitespace-nowrap" colSpan={2}>{t('packCover.total')}</td>
            <td className="pt-1 pr-2 font-display text-[11pt] font-bold whitespace-nowrap text-right"><span data-testid="pack-cover-total-km">{formatKmTenths(totals.kmTenths)}</span></td>
            <td className="pt-1 pr-2 font-display text-[11pt] font-bold whitespace-nowrap text-right"><span data-testid="pack-cover-total-gain">{totals.gainMissing === cover.length ? '—' : `${totals.gain}${totals.gainMissing > 0 ? '*' : ''}`}</span></td>
            <td colSpan={3} />
          </tr>
        </tfoot>
      </table>

      <PackCoverWeeks rows={cover} />

      <div data-testid="pack-cover-notes" className="mt-3 space-y-0.5 text-[7pt] text-ink/85">
        <p>{t('packCover.noteFigures', { band: GAIN_DEAD_BAND_M })}</p>
        {totals.gainMissing > 0 && totals.gainMissing < cover.length && (
          <p data-testid="pack-cover-gain-note">{t('packCover.gainMissing', { count: totals.gainMissing })}</p>
        )}
        <p>{t('packCover.noteFinish', { preset: presetLabel(t, effort, position), ftp: rider.ftpWkg, weight: rider.weightKg })}</p>
        <p>{t('packCover.noteCol')}</p>
      </div>

      <footer className="mt-3 pt-1 border-t border-ink flex justify-between gap-4 text-[6.5pt] text-ink/85">
        <span>{savedOn ? t('packCover.saved', { date: savedOn }) : ''}</span>
        <span className="shrink-0">{t('roadbook.printed', { date: printedOn })}</span>
      </footer>
    </div>
  )
}

function Th({ right = false, children }: { right?: boolean; children: ReactNode }) {
  return <th scope="col" className={`py-[2px] pr-2 text-[7.5pt] font-semibold text-ink/85 border-b border-ink whitespace-nowrap ${right ? 'text-right' : ''}`}>{children}</th>
}

/** One line per cell: a long name or col truncates (its full text in the title), never wraps */
function Td({ num = false, right = false, bold = false, title, children }: { num?: boolean; right?: boolean; bold?: boolean; title?: string; children: ReactNode }) {
  return (
    <td
      title={title}
      className={`py-[3px] pr-2 border-b border-ink/35 whitespace-nowrap overflow-hidden text-ellipsis ${num ? 'font-display text-[11pt] leading-tight' : 'text-[9pt]'} ${right ? 'text-right' : ''} ${bold ? 'font-bold' : ''}`}
    >
      {children}
    </td>
  )
}

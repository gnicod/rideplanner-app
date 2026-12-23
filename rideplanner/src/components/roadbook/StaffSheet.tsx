import { Fragment, useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../../store/route-store'
import { useTeamPackStore, type TeamPackRow } from '../../store/team-pack-store'
import { useNow } from '../../hooks/use-forecast'
import { effectiveStart } from '../../lib/team-pack'
import { usableStart } from '../../lib/pack-forecast'
import { km1 } from '../../lib/pack-cover'
import { filterStaffRows, packRowNotes, PACK_NOTE_MAX_OFF_ROUTE_M, STAFF_FILTERS, staffRows, type StaffFilter } from '../../lib/staff-sheet'
import { carNoteRows, staffAddedRows, type StaffNoteKind } from '../../lib/staff-notes'
import { riderFrom } from '../../lib/ride-time'
import { presetLabel } from '../../lib/preset-label'
import { formatPrintClock } from '../../lib/ride-eta'
import { NoStartChip } from './NoStartChip'
import { MeetingPoint, MeetingQr } from './MeetingPoint'

/** Printable width of A4 portrait with the roadbook's 8 mm margins, in mm */
const PAGE_WIDTH_MM = 194

/**
 * The staff sheet: every feed and meeting note of the pack, stage by stage, with the km and
 * the ETA its stage page prints ("—" for a stage with no start, never a guessed clock), and
 * where the car goes (coordinates and Open in Maps on screen, a QR code on paper). Then, in a
 * list of its own, the notes staff added on /team ("Added by staff"), and above both each
 * stage's car note, as typed (we never route the car: no line, no time). A type filter
 * (All / Feed / Meeting) narrows screen and paper alike. No ratings, no estimates
 */
export function StaffSheet({ rows, team }: { rows: TeamPackRow[]; team: string }) {
  const { t, i18n } = useTranslation()
  const now = useNow()
  const currentUser = useRouteStore((s) => s.currentUser)
  const effort = useRouteStore((s) => s.rideEffort)
  const position = useRouteStore((s) => s.ridePosition)
  const filter = useTeamPackStore((s) => s.staffFilter)
  const setFilter = useTeamPackStore((s) => s.setStaffFilter)
  const rider = useMemo(() => riderFrom(currentUser, { effort, position }), [currentUser, effort, position])
  const packNotes = useMemo(() => rows.map((r) => packRowNotes(r)), [rows])
  const stages = useMemo(
    () => rows.map((r, i) => ({ name: r.name, data: r.data, start: usableStart(effectiveStart(r), now), notes: packNotes[i].notes })),
    [rows, packNotes, now],
  )
  const all = useMemo(() => staffRows(stages, rider), [stages, rider])
  // What staff typed on /team: its own list, never mixed with the files' notes
  const added = useMemo(
    () => staffAddedRows(rows.map((r, i) => ({ name: r.name, data: r.data, start: stages[i].start, staffNotes: r.staffNotes })), rider),
    [rows, stages, rider],
  )
  const cars = carNoteRows(rows)
  const fileRows = filterStaffRows(all, filter)
  const addedRows = filterStaffRows(added, filter)
  const shownCount = fileRows.length + addedRows.length
  const nothing = all.length === 0 && added.length === 0
  const noStart = (stage: number) => stages[stage - 1]?.start === null
  const skipped = packNotes.reduce((sum, n) => sum + n.skipped, 0)
  const printedOn = new Date(now).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' })
  // The filter's short words ("Feed", "Meeting", "Other"): the type column is narrow
  const kindLabel = (kind: StaffNoteKind) => t(`staffSheet.filter.${kind}`)
  const filterEmpty = t(`staffSheet.emptyFilter.${filter === 'all' ? 'feed' : filter}`)

  return (
    <div
      data-testid="staff-sheet"
      data-filter={filter}
      style={{ width: `${PAGE_WIDTH_MM}mm` }}
      className="bg-paper text-ink text-[8pt] leading-snug font-sans [print-color-adjust:exact]"
    >
      <header className="border-b-2 border-ink pb-1.5 mb-2 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <div data-testid="staff-sheet-eyebrow" className="text-[7.5pt] font-medium text-ink/80 truncate">
            {team ? t('roadbook.titleTeam', { team }) : t('roadbook.title')}
          </div>
          <h1 className="mt-0.5 font-display text-[19pt] font-bold leading-none truncate">{t('staffSheet.title')}</h1>
        </div>
        <div className="shrink-0 text-right">
          <div data-testid="staff-sheet-count" className="font-display text-[11pt] font-semibold whitespace-nowrap">
            {t('staffSheet.count', { count: shownCount })}
          </div>
          {filter !== 'all' && (
            <div data-testid="staff-sheet-filter-label" className="text-[7.5pt] font-medium whitespace-nowrap">{t(`staffSheet.only.${filter}`)}</div>
          )}
        </div>
      </header>

      {/* The type filter: the paper follows it, so it is set here, before printing */}
      <div role="group" aria-label={t('staffSheet.filterLabel')} data-testid="staff-sheet-filter" className="mb-2 flex items-center gap-1 print:hidden">
        <span className="mr-1 text-[8pt] text-ink/75">{t('staffSheet.filterLabel')}</span>
        {STAFF_FILTERS.map((f: StaffFilter) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={`min-h-11 pointer-fine:min-h-7 px-2.5 rounded-lg border text-[8.5pt] font-semibold ${filter === f ? 'border-ink bg-ink text-paper' : 'border-ink/25 hover:bg-ink/5'}`}
          >
            {t(`staffSheet.filter.${f}`)}
          </button>
        ))}
      </div>

      {cars.length > 0 && (
        // Where each car goes, as staff typed it. No car route is computed: never a line or a time
        <section data-testid="staff-cars" className="mb-2 break-inside-avoid">
          <h2 className="font-display text-[10pt] font-bold border-b border-ink pb-[2px]">{t('staffSheet.carsTitle')}</h2>
          {cars.map((c) => (
            <p key={c.stage} data-testid="staff-car" data-stage={c.stage} className="py-[3px] border-b border-ink/35 text-[9pt] break-words">
              <b className="font-display text-[10pt] mr-2 whitespace-nowrap">{t('staffSheet.stage', { n: c.stage })}</b>
              <span data-testid="staff-car-note">{c.note}</span>
            </p>
          ))}
        </section>
      )}

      {nothing || shownCount === 0
        ? (
          <div data-testid="staff-sheet-empty" className="py-6 text-center">
            <p className="font-display text-[14pt] font-bold">{t('staffSheet.empty')}</p>
            <p className="mt-1 text-[8.5pt] text-ink/80">{nothing ? t('staffSheet.emptyPack') : filterEmpty}</p>
          </div>
        )
        : (
          <>
            {/* Titled only when staff added notes too: two lists, never mixed */}
            {added.length > 0 && <SectionTitle testId="staff-files-title">{t('staffSheet.filesTitle')}</SectionTitle>}
            {fileRows.length > 0
              ? <StaffTable rows={fileRows} noStart={noStart} kindLabel={kindLabel} tableTestId="staff-sheet-table" rowTestId="staff-row" stageTestId="staff-stage" />
              : <p data-testid="staff-files-empty" className="py-1 text-[8.5pt] text-ink/80">{all.length === 0 ? t('staffSheet.filesEmpty') : filterEmpty}</p>}
            <SectionTitle testId="staff-added-title">{t('staffSheet.addedTitle')}</SectionTitle>
            {addedRows.length > 0
              ? <StaffTable rows={addedRows} noStart={noStart} kindLabel={kindLabel} tableTestId="staff-added-table" rowTestId="staff-added-row" stageTestId="staff-added-stage" />
              : <p data-testid="staff-added-empty" className="py-1 text-[8.5pt] text-ink/80">{added.length === 0 ? t('staffSheet.addedEmpty') : filterEmpty}</p>}
          </>
        )}

      <div data-testid="staff-sheet-notes" className="mt-3 space-y-0.5 text-[7pt] text-ink/85">
        <p>{t('staffSheet.noteSource')}</p>
        {added.length > 0 && <p data-testid="staff-sheet-added-note">{t('staffSheet.addedNote')}</p>}
        <p>{t('staffSheet.noteTimes', { preset: presetLabel(t, effort, position), ftp: rider.ftpWkg, weight: rider.weightKg })}</p>
        {[...fileRows, ...addedRows].some((r) => noStart(r.stage)) && <p>{t('staffSheet.noteNoStart')}</p>}
        {skipped > 0 && <p data-testid="staff-sheet-skipped">{t('staffSheet.skipped', { count: skipped, m: PACK_NOTE_MAX_OFF_ROUTE_M })}</p>}
      </div>

      <footer className="mt-3 pt-1 border-t border-ink flex justify-end gap-4 text-[6.5pt] text-ink/85">
        <span className="shrink-0">{t('roadbook.printed', { date: printedOn })}</span>
      </footer>
    </div>
  )
}

/** A list's title on the sheet ("From the stage files", "Added by staff") */
function SectionTitle({ testId, children }: { testId: string; children: ReactNode }) {
  return <h2 data-testid={testId} className="mt-2 font-display text-[10pt] font-bold break-after-avoid">{children}</h2>
}

interface SheetRow {
  stage: number
  stageName: string
  id: string
  kind: StaffNoteKind
  text: string
  distance: number
  eta: number | null
  lat: number
  lng: number
}

/**
 * One list of notes, stage by stage: a heading row (its name, "NO START SET" when it has none),
 * then its notes with km, ETA ("—" without a start), the note and where the car goes
 */
function StaffTable({ rows, noStart, kindLabel, tableTestId, rowTestId, stageTestId }: {
  rows: readonly SheetRow[]
  noStart: (stage: number) => boolean
  kindLabel: (kind: StaffNoteKind) => string
  tableTestId: string
  rowTestId: string
  stageTestId: string
}) {
  const { t } = useTranslation()
  const groups = useMemo(() => {
    const out: { stage: number; name: string; rows: SheetRow[] }[] = []
    for (const row of rows) {
      const last = out[out.length - 1]
      if (last && last.stage === row.stage) last.rows.push(row)
      else out.push({ stage: row.stage, name: row.stageName, rows: [row] })
    }
    return out
  }, [rows])
  return (
    <table data-testid={tableTestId} className="w-full table-fixed border-collapse tabular-nums text-left">
      <colgroup>
        <col className="w-[12mm]" />
        <col className="w-[28mm]" />
        <col className="w-[14mm]" />
        <col className="w-[14mm]" />
        <col />
        <col className="w-[56mm]" />
      </colgroup>
      <thead>
        <tr>
          <Th>{t('staffSheet.col.stage')}</Th>
          <Th>{t('staffSheet.col.type')}</Th>
          <Th right>{t('staffSheet.col.km')}</Th>
          <Th>{t('staffSheet.col.eta')}</Th>
          <Th>{t('staffSheet.col.note')}</Th>
          <Th>{t('staffSheet.col.place')}</Th>
        </tr>
      </thead>
      <tbody>
        {groups.map((g) => (
          <Fragment key={g.stage}>
            <tr data-testid={stageTestId} data-stage={g.stage} className="break-after-avoid">
              <td colSpan={6} className="pt-2 pb-[2px] border-b border-ink">
                <span className="flex items-center gap-2 min-w-0">
                  <span className="font-display text-[10pt] font-bold whitespace-nowrap">{t('staffSheet.stage', { n: g.stage })}</span>
                  <span className="min-w-0 truncate text-[9pt] font-medium" title={g.name}>{g.name}</span>
                  {noStart(g.stage) && <NoStartChip label={t('roadbook.noStartSet')} size="cell" testId="staff-no-start" />}
                </span>
              </td>
            </tr>
            {g.rows.map((r) => (
              <tr key={r.id} data-testid={rowTestId} data-stage={r.stage} data-kind={r.kind} className="break-inside-avoid align-top">
                <Td num bold>{r.stage}</Td>
                <Td bold small><span data-testid="staff-type">{kindLabel(r.kind)}</span></Td>
                <Td num right><span data-testid="staff-km">{km1(r.distance)}</span></Td>
                <Td num>
                  <span data-testid="staff-eta" data-clock={r.eta !== null || undefined} className="block whitespace-nowrap tabular-nums">
                    {r.eta !== null ? formatPrintClock(new Date(r.eta)) : '—'}
                  </span>
                </Td>
                <td className="py-[3px] pr-2 border-b border-ink/35 text-[9pt] break-words">
                  <span data-testid="staff-text">{r.text}</span>
                </td>
                <td className="py-[3px] pr-1 border-b border-ink/35">
                  {/* A 22 mm QR on paper, floated right of the coordinates */}
                  <MeetingQr poi={{ lat: r.lat, lng: r.lng, name: r.text, note: r.text }} />
                  <MeetingPoint poi={{ lat: r.lat, lng: r.lng, name: r.text, note: r.text }} actionsRow />
                </td>
              </tr>
            ))}
          </Fragment>
        ))}
      </tbody>
    </table>
  )
}

function Th({ right = false, children }: { right?: boolean; children: ReactNode }) {
  return <th scope="col" className={`py-[2px] pr-2 text-[7.5pt] font-semibold text-ink/85 border-b border-ink whitespace-nowrap ${right ? 'text-right' : ''}`}>{children}</th>
}

/** Figures and the type stay on one line, never cut */
function Td({ num = false, right = false, bold = false, small = false, children }: { num?: boolean; right?: boolean; bold?: boolean; small?: boolean; children: ReactNode }) {
  const size = num ? 'font-display text-[11pt] leading-tight' : small ? 'text-[8.5pt]' : 'text-[9pt]'
  return (
    <td className={`py-[3px] pr-2 border-b border-ink/35 whitespace-nowrap ${size} ${right ? 'text-right' : ''} ${bold ? 'font-bold' : ''}`}>
      {children}
    </td>
  )
}

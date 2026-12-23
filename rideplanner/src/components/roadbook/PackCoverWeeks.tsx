import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useTargets } from '../../store/target-store'
import type { CoverRow } from '../../lib/pack-cover'
import { formatKmTenths } from '../../lib/pack-cover'
import { formatElapsed } from '../../lib/roadbook'
import { formatTarget, type TargetCheck, type TargetKind } from '../../lib/target-check'
import { coverWeeks, shownWeek, showWeekBlock, weekChecks, weekFigures, type WeekFigures } from '../../lib/week-target'

const MINUS = '−'

/**
 * The cover's week block: each week's km, D+ and riding time (the sums of the stage
 * pages), against the week target set on /team. Neutral ink: a gap is a fact, not a
 * verdict, so no colour and no advice. Without a target the figures print alone; a pack
 * with no stage start prints the pack total and says how to group it by week
 */
export function PackCoverWeeks({ rows }: { rows: readonly CoverRow[] }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const targets = useTargets((s) => s.weekTargets)
  const weeks = coverWeeks(rows)
  if (rows.length === 0 || !showWeekBlock(weeks, targets)) return null
  const anyTarget = targets.distance !== null || targets.gain !== null || targets.time !== null

  const num = (n: number) => n.toLocaleString(lang)
  const day = (ms: number) => new Date(ms).toLocaleDateString(lang, { weekday: 'short', day: 'numeric', month: 'short' })
  const value = (kind: TargetKind, v: number) =>
    kind === 'distance' ? `${formatTarget('distance', v)} km` : kind === 'gain' ? `${num(v)} m` : formatElapsed(v * 60)
  // The gap carries its unit; km to the whole km (a week's plan is not read to 100 m)
  const gapText = (kind: TargetKind, gap: number) => {
    const abs = kind === 'distance' ? Math.round(Math.abs(gap)) : Math.abs(gap)
    if (abs === 0) return '±0'
    const sign = gap < 0 ? MINUS : '+'
    return `${sign}${kind === 'distance' ? `${abs} km` : kind === 'gain' ? `${num(abs)} m` : formatElapsed(abs * 60)}`
  }

  const cell = (kind: TargetKind, f: WeekFigures, check: TargetCheck | null) => {
    const shown = shownWeek(f)[kind]
    const star = kind !== 'distance' && shown !== null && f.missing > 0 ? '*' : ''
    const figure = shown === null ? '—' : kind === 'distance' ? `${formatKmTenths(f.kmTenths)} km` : `${value(kind, shown)}${star}`
    return (
      <>
        <span data-testid={`pack-cover-week-${kind}`} className="font-display text-[10pt] font-semibold">{figure}</span>
        {check && check.state !== 'none' && (
          <span data-testid={`pack-cover-week-${kind}-target`} data-gap={check.state === 'set' ? check.gap : undefined}>
            {' · '}
            {/* The target and its gap stay on one line: a wrap moves them together */}
            <span className="whitespace-nowrap">
              {t('packCover.week.target', { value: value(kind, check.target) })}
              {check.state === 'set' && ` (${gapText(kind, check.gap)})`}
            </span>
          </span>
        )}
      </>
    )
  }

  const row = (key: string, label: ReactNode, f: WeekFigures, held: boolean, testId: string) => {
    const checks = held ? weekChecks(f, targets) : null
    return (
      <tr key={key} data-testid={testId} className="break-inside-avoid align-top">
        <Td>
          <span className="font-semibold">{label}</span>
          <span className="block text-[7pt] text-ink/80">{t('packCover.week.stages', { count: f.stages })}</span>
        </Td>
        <Td>{cell('distance', f, checks?.distance ?? null)}</Td>
        <Td>{cell('gain', f, checks?.gain ?? null)}</Td>
        <Td>{cell('time', f, checks?.time ?? null)}</Td>
      </tr>
    )
  }

  // Every stage sits in one row (a week, the undated row or the pack total)
  const missing = weekFigures(rows).missing

  return (
    <section data-testid="pack-cover-weeks" data-mode={weeks.mode} className="mt-4 break-inside-avoid">
      <h2 className="font-display text-[11pt] font-bold leading-tight border-b border-ink pb-0.5">
        {weeks.mode === 'pack' ? t('packCover.week.titlePack') : anyTarget ? t('packCover.week.titleTarget') : t('packCover.week.title')}
      </h2>
      <table className="w-full table-fixed border-collapse tabular-nums text-left text-[8pt]">
        <colgroup>
          <col className="w-[38mm]" />
          <col className="w-[44mm]" />
          <col className="w-[56mm]" />
          <col className="w-[56mm]" />
        </colgroup>
        <thead>
          <tr>
            {/* No week to name without a start: the row says "Pack total" */}
            <Th>{weeks.mode === 'pack' ? '' : t('packCover.week.col.week')}</Th>
            <Th>{t('packCover.week.col.km')}</Th>
            <Th>{t('packCover.week.col.gain')}</Th>
            <Th>{t('packCover.week.col.time')}</Th>
          </tr>
        </thead>
        <tbody>
          {weeks.mode === 'pack'
            ? row('pack', t('packCover.week.pack'), weeks.total, true, 'pack-cover-week')
            : (
                <>
                  {weeks.weeks.map((w) => row(String(w.monday), t('packCover.week.range', { from: day(w.monday), to: day(w.sunday) }), w.figures, true, 'pack-cover-week'))}
                  {weeks.undated && row('undated', t('packCover.week.undated'), weeks.undated, false, 'pack-cover-week-undated')}
                </>
              )}
        </tbody>
      </table>
      <div className="mt-1 space-y-0.5 text-[7pt] text-ink/85">
        {weeks.mode === 'pack' && <p data-testid="pack-cover-week-no-start" className="font-semibold text-ink">{t('packCover.week.noStart')}</p>}
        {weeks.mode === 'weeks' && weeks.undated && (
          <p data-testid="pack-cover-week-undated-note">{t('packCover.week.undatedNote', { count: weeks.undated.stages })}</p>
        )}
        {missing > 0 && <p data-testid="pack-cover-week-missing">{t('packCover.week.missing', { count: missing })}</p>}
        {weeks.mode === 'weeks' && <p>{t('packCover.week.note')}</p>}
      </div>
    </section>
  )
}

function Th({ children }: { children: ReactNode }) {
  return <th scope="col" className="py-[2px] pr-2 text-[7.5pt] font-semibold text-ink/85 border-b border-ink whitespace-nowrap">{children}</th>
}

/** Cells wrap rather than clip: a long target line drops its gap to a second line */
function Td({ children }: { children: ReactNode }) {
  return <td className="py-[3px] pr-2 border-b border-ink/35 break-words">{children}</td>
}

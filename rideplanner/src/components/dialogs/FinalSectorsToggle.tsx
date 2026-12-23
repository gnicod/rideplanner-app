import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { useState } from 'react'
import { Flag, Info, Printer } from 'lucide-react'
import type { SectorRow } from '../../lib/final-sectors'
import type { WindowMax } from '../../hooks/use-final-sectors'

interface Props {
  checked: boolean
  count: number
  /** "Last climb: Col de Sarenne, top at km 161, 8.3 km to go": the climb the points are built on */
  climbLine?: string
  /** A "Win500" point is in the list: one plain line says where and how steep */
  windowMax?: WindowMax | null
  /** The screen list, shown while the option is on: each point with what its name can't say */
  rows?: SectorRow[]
  /** "Col de Sarenne" or "Climb 3": the climb a Climb point's "foot of" names */
  climbLabel?: string
  onToggle: () => void
  /** "Print final 10 km": opens the final-10 km card print view (the dialog closes first) */
  onPrintCard?: () => void
}

/**
 * Why the steepest 500 m and its km marker show different gradients ("overlaps km 10–9; KM10
 * averages the whole km"): behind a tap, not in the line. Null for other rows
 */
function overlapText(t: TFunction, row: SectorRow): string | null {
  const n = row.note
  if (n.kind !== 'steepest' || n.km == null) return null
  return t(n.inside ? 'exportShare.finalSectorsInside' : 'exportShare.finalSectorsOverlaps', { from: n.km, to: n.km - 1 })
}

/** The screen-only explanation of a row, or null when the FIT name says it all */
function noteText(t: TFunction, row: SectorRow, climbLabel: string | undefined): string | null {
  const n = row.note
  switch (n.kind) {
    case 'top':
      return t('exportShare.finalSectorsTop', { run: n.runM, grad: n.grad.toFixed(1) })
    case 'foot': {
      const climb = n.climb ?? climbLabel
      return climb ? t('exportShare.finalSectorsFoot', { climb }) : null
    }
    case 'steepest':
      // The overlap with the km marker is behind the row's info tap (overlapText)
      return n.climb ? t('exportShare.finalSectorsSteepestIn', { climb: n.climb }) : null
    case 'cobbles':
      return t('exportShare.finalSectorsCobbles', { length: n.lengthKm, from: n.fromKm, to: n.toKm })
    default:
      return null
  }
}

/**
 * "Final 20 km sectors" in Export and share -> Files: km-to-go markers with the next km's
 * gradient, the last climb, cobbles and the flamme rouge as course points. Same row look as
 * "Include refills" just above it; once on, the list of points with screen-only details
 */
export function FinalSectorsToggle({ checked, count, climbLine, windowMax, rows, climbLabel, onToggle, onPrintCard }: Props) {
  const { t } = useTranslation()
  const [whyOpen, setWhyOpen] = useState(false)
  return (
    <div className="rounded-control border border-border">
      <div className="min-h-11 flex items-center gap-2 pl-3 pr-1.5">
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={checked}
          onClick={onToggle}
          className="flex-1 min-w-0 min-h-11 flex items-center gap-3 text-left text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 rounded-md"
        >
          <span
            aria-hidden="true"
            className={`w-8 h-5 shrink-0 rounded-full p-0.5 flex transition-colors ${checked ? 'bg-accent justify-end' : 'bg-bg-sunken justify-start border border-border'}`}
          >
            <span className="w-3.5 h-3.5 rounded-full bg-bg-card shadow-sm" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="flex items-center gap-1 text-[13px] font-medium leading-tight">
              <Flag size={13} className="text-accent shrink-0" aria-hidden="true" />
              {t('exportShare.finalSectors')}
            </span>
            <span className="block text-[12px] text-text-muted leading-tight">
              {t('exportShare.finalSectorsHint', { count })}
            </span>
            {climbLine && (
              <span data-testid="final-sectors-climb" className="block text-[12px] text-text-muted leading-tight break-words">
                {climbLine}
              </span>
            )}
            {windowMax && (
              <span data-testid="final-sectors-legend" className="block text-[12px] text-text-muted leading-tight truncate">
                {t('exportShare.finalSectorsWin500', { km: windowMax.toGoKm, grad: windowMax.grad })}
              </span>
            )}
          </span>
        </button>
      </div>
      {checked && rows && rows.length > 0 && (
        <ol
          data-testid="final-sectors-list"
          aria-label={t('exportShare.finalSectorsList')}
          className="mx-3 mb-2 pt-1.5 border-t border-border flex flex-col gap-1"
        >
          {rows.map((row) => {
            const note = noteText(t, row, climbLabel)
            const why = overlapText(t, row)
            return (
              <li key={row.id} data-testid="final-sectors-row" className="flex flex-wrap items-baseline gap-x-2 text-[12px] leading-tight">
                <span data-testid={row.name ? 'final-sectors-name' : undefined} className={`w-28 shrink-0 font-mono text-[11px] ${row.name ? 'font-semibold text-text-main' : 'text-text-muted italic'}`}>
                  {row.name ?? t('exportShare.finalSectorsFact')}
                </span>
                <span data-testid="final-sectors-note" className="flex-1 min-w-0 text-text-muted">
                  {row.note.kind === 'cobbles'
                    ? note
                    : [t('exportShare.finalSectorsToGo', { km: row.toGoKm }), note].filter(Boolean).join(' · ')}
                </span>
                {why && (
                  // 28 px with a mouse, 44 px on touch; the explanation opens under the row
                  <button
                    type="button"
                    data-testid="final-sectors-why"
                    aria-expanded={whyOpen}
                    aria-label={t('exportShare.finalSectorsWhy')}
                    title={t('exportShare.finalSectorsWhy')}
                    onClick={() => setWhyOpen((o) => !o)}
                    className={`self-center shrink-0 w-7 h-7 pointer-coarse:w-11 pointer-coarse:h-11 -my-1.5 pointer-coarse:-my-3 flex items-center justify-center rounded-md transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${whyOpen ? 'text-accent' : 'text-text-muted'}`}
                  >
                    <Info size={14} aria-hidden="true" />
                  </button>
                )}
                {why && whyOpen && (
                  <span data-testid="final-sectors-why-text" className="basis-full pl-30 pb-0.5 text-[11.5px] text-text-muted first-letter:uppercase">
                    {why}
                  </span>
                )}
              </li>
            )
          })}
        </ol>
      )}
      {onPrintCard && (
        <div className="mx-3 mb-1.5 pt-1 border-t border-border">
          <button
            type="button"
            role="menuitem"
            data-testid="final-card-print"
            onClick={onPrintCard}
            className="min-h-11 pointer-fine:min-h-8 inline-flex items-center gap-1.5 text-[12px] font-semibold text-accent hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 rounded-md"
          >
            <Printer size={13} aria-hidden="true" />
            {t('finalCard.print')}
          </button>
        </div>
      )}
    </div>
  )
}

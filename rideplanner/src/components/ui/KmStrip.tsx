import { useTranslation } from 'react-i18next'
import type { KmBlock } from '../../lib/climbs'
import { gradientColor } from '../../utils/geo'

/** A stretch to outline on the strip (the steepest 500 m of a col side), km like the blocks */
export interface KmMark {
  start: number
  end: number
  label: string
}

/** Per-km gradient strip for a climb or selection, same colours as the profile line */
export function KmStrip({ blocks, compact = false, mark }: { blocks: KmBlock[]; compact?: boolean; mark?: KmMark }) {
  const { t } = useTranslation()
  if (blocks.length < 2) return null
  const showNumbers = !compact && blocks.length <= 12
  const describe = (b: KmBlock) =>
    t('elevation.kmBlock', { from: b.start.toFixed(1), to: b.end.toFixed(1), grade: b.grad.toFixed(1) })
  const from = blocks[0].start
  const span = Math.max(0.001, blocks[blocks.length - 1].end - from)
  const markLeft = mark ? Math.max(0, Math.min(100, ((mark.start - from) / span) * 100)) : 0
  const markWidth = mark ? Math.max(1.5, Math.min(100 - markLeft, ((mark.end - mark.start) / span) * 100)) : 0
  const strip = (
    <div
      role="img"
      aria-label={`${t('elevation.kmStrip')}: ${blocks.map(describe).join(', ')}${mark ? `. ${mark.label}` : ''}`}
      className={`flex w-full overflow-hidden ${compact ? 'h-1.5 rounded-full' : 'h-4 rounded-md'}`}
    >
      {blocks.map((b) => (
        <div
          key={b.start}
          title={describe(b)}
          className={`h-full flex items-center justify-center border-r border-bg-card/60 last:border-r-0 text-[9px] font-semibold tabular-nums ${b.grad >= 11 ? 'text-paper' : 'text-ink'}`}
          style={{ flexGrow: b.end - b.start, flexBasis: 0, background: gradientColor(b.grad) }}
        >
          {showNumbers && Math.round(b.grad)}
        </div>
      ))}
    </div>
  )
  if (!mark) return strip
  // The outline sits over the strip (not a new colour: the grade colours stay readable) and
  // a caption under it says what it marks, so the outline isn't the only channel
  return (
    <div data-testid="km-strip-mark" className="flex flex-col gap-0.5">
      <div className="relative">
        {strip}
        <span
          aria-hidden="true"
          className="absolute -inset-y-0.5 rounded-[5px] border-2 border-text-main pointer-events-none"
          style={{ left: `${markLeft}%`, width: `${markWidth}%` }}
        />
      </div>
      <span
        aria-hidden="true"
        className="self-start text-[10.5px] font-medium leading-tight text-text-muted whitespace-nowrap"
        style={{ marginLeft: `min(${markLeft}%, calc(100% - 8rem))` }}
      >
        {mark.label}
      </span>
    </div>
  )
}

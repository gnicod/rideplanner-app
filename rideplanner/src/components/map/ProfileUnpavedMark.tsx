import { useTranslation } from 'react-i18next'
import { CHART_PADDING } from '../../hooks/use-elevation-chart'
import { stretchLabel, stretchText } from '../../hooks/use-surface'
import type { UnpavedStretch } from '../../lib/unpaved-stretch'

interface Props {
  stretch: UnpavedStretch
  /** Visible distance window of the chart, in metres */
  view: { start: number; end: number }
  /** Horizontal padding of the chart container (px-4), like the surface band */
  inset: number
  onZoom: (startM: number, endM: number) => void
}

/**
 * The longest unpaved stretch on the profile, KmStrip-mark style: a text-main outline over
 * the surface band (no new hue, the band colours stay readable) and a caption pill in the
 * band's own row, "Longest unpaved 9.4 km · after 62 km · gravel" ("Gravel 9.4 km · after 62 km" on phones),
 * which zooms profile and map to it.
 * No extra row: the docked plot is short, every px is profile. The pill sits after the
 * outline (before it when the stretch is in the right half) and slides over the outline only
 * when there is no room beside it; out of the zoomed view it waits at that edge
 */
export function ProfileUnpavedMark({ stretch, view, inset, onZoom }: Props) {
  const { t } = useTranslation()
  const span = view.end - view.start
  if (span <= 0) return null

  const pct = (m: number) => Math.max(0, Math.min(100, ((m - view.start) / span) * 100))
  const left = pct(stretch.startM)
  const right = pct(stretch.endM)
  const inView = stretch.endM > view.start && stretch.startM < view.end
  // After the outline when it sits in the left half, before it otherwise
  const after = (left + right) / 2 < 50
  const label = stretchText(t, 'surface.longestZoom', stretch)

  return (
    <div
      data-testid="profile-unpaved-mark"
      data-start={Math.round(stretch.startM)}
      data-end={Math.round(stretch.endM)}
      className="absolute bottom-0 z-20 h-5 pointer-events-none"
      style={{
        left: inset + CHART_PADDING.left,
        width: `calc(100% - ${inset * 2 + CHART_PADDING.left + CHART_PADDING.right}px)`,
      }}
    >
      {inView && (
        <span
          data-testid="profile-unpaved-outline"
          aria-hidden="true"
          // Hugs the 8 px band colour (band cells are py-1.5 in a 20 px row)
          className="absolute top-1 h-3 rounded-[4px] border-2 border-text-main"
          style={{ left: `${left}%`, width: `max(6px, ${right - left}%)` }}
        />
      )}
      {/* The spacer shrinks before the pill does: the pill never leaves the plot */}
      <div className={`absolute inset-0 flex items-center ${after ? '' : 'flex-row-reverse'}`}>
        <div className="shrink min-w-0" style={{ width: `calc(${after ? right : 100 - left}% + 4px)` }} />
        <button
          type="button"
          data-testid="profile-unpaved-caption"
          aria-label={label}
          title={label}
          onClick={() => onZoom(stretch.startM, stretch.endM)}
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          // 16 px pill; on touch the hit area grows up over the axis labels: 14 px inside the border
          // + 28 up + 4 down = 46 px (::before insets count from the padding box)
          className="relative shrink-0 h-4 px-1.5 flex items-center rounded-full bg-bg-card border border-border-strong pointer-events-auto text-[10.5px] font-semibold leading-none text-text-main whitespace-nowrap tabular-nums shadow-sm hover:text-accent hover:border-accent/60 before:absolute before:-inset-x-1 before:-inset-y-1 pointer-coarse:before:-top-7"
        >
          {/* Narrow plots (phones) get the map pill's short label, so the caption doesn't
              slide over the band: "Gravel 9.2 km · after 20 km" */}
          <span className="hidden @xl:inline">{stretchText(t, 'surface.longest', stretch)}</span>
          <span className="@xl:hidden">{stretchLabel(t, stretch)}</span>
        </button>
      </div>
    </div>
  )
}

import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { CHART_PADDING } from '../../hooks/use-elevation-chart'
import { useRouteStore } from '../../store/route-store'
import { useStages } from '../../hooks/use-stages'
import { addSplit, moveSplit } from '../../lib/stages'

interface Props {
  /** Visible distance window of the chart, in metres */
  view: { start: number; end: number }
  /** Chart container padding in px (px-4 / pt-3 / pb-1): the canvas starts there */
  inset: { left: number; top: number; bottom: number }
}

/**
 * Day ends on the elevation profile: a dashed line and a "D1" tag per split. Display only,
 * until the rider turns on "Edit on profile" in the plan panel: then a click on the plot
 * adds a split there, a tag drags to move its split, and its × removes it. HTML over the
 * canvas (like the note markers), so the chart hook doesn't change
 */
export function ProfileStageMarkers({ view, inset }: Props) {
  const { t } = useTranslation()
  const isEditing = useRouteStore((s) => s.isEditingStages)
  const setStages = useRouteStore((s) => s.setStages)
  const addToast = useRouteStore((s) => s.addToast)
  const { splits, totalM } = useStages()
  const layerRef = useRef<HTMLDivElement>(null)
  // While dragging: the split index and where it is now (committed on release)
  const [drag, setDrag] = useState<{ index: number; atM: number } | null>(null)
  const [ghost, setGhost] = useState<number | null>(null)

  const span = view.end - view.start
  if (span <= 0 || (splits.length === 0 && !isEditing)) return null

  const distanceAt = (clientX: number): number => {
    const rect = layerRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return view.start
    const f = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    return view.start + f * span
  }
  const pct = (m: number) => ((m - view.start) / span) * 100

  const shown = splits
    .map((s, index) => ({ index, atM: drag?.index === index ? drag.atM : s.atM }))
    .filter(({ atM }) => atM >= view.start && atM <= view.end)

  return (
    <div
      ref={layerRef}
      data-testid="profile-stage-layer"
      className={`absolute z-20 ${isEditing ? 'pointer-events-auto cursor-copy' : 'pointer-events-none'}`}
      style={{
        left: inset.left + CHART_PADDING.left,
        top: inset.top,
        bottom: inset.bottom + CHART_PADDING.bottom,
        width: `calc(100% - ${inset.left * 2 + CHART_PADDING.left + CHART_PADDING.right}px)`,
      }}
      // In edit mode the layer owns the pointer: no chart selection or scrub underneath
      onMouseDown={isEditing ? (e) => e.stopPropagation() : undefined}
      onTouchStart={isEditing ? (e) => e.stopPropagation() : undefined}
      onPointerMove={isEditing && !drag ? (e) => setGhost(distanceAt(e.clientX)) : undefined}
      onPointerLeave={() => setGhost(null)}
      onClick={isEditing ? (e) => {
        const next = addSplit(splits, distanceAt(e.clientX), totalM)
        if (next) setStages(next)
        else addToast(t('stages.tooClose'), 'info')
      } : undefined}
    >
      {isEditing && ghost !== null && !drag && (
        <div className="absolute top-0 bottom-0 border-l border-dashed border-accent/60 pointer-events-none" style={{ left: `${pct(ghost)}%` }}>
          <span className="absolute top-0 left-1 px-1 rounded bg-bg-card/90 text-[10px] font-mono-data text-accent whitespace-nowrap">
            {(ghost / 1000).toFixed(1)} km
          </span>
        </div>
      )}

      {shown.map(({ index, atM }) => (
        <div
          key={index}
          data-testid="profile-stage-marker"
          className="absolute top-0 bottom-0 -translate-x-px border-l-2 border-dashed border-stage-marker/70 pointer-events-none"
          style={{ left: `${pct(atM)}%` }}
        >
          <div
            role={isEditing ? 'slider' : undefined}
            aria-label={t('stages.marker', { n: index + 1 })}
            aria-valuemin={isEditing ? 0 : undefined}
            aria-valuemax={isEditing ? Math.round(totalM / 1000) : undefined}
            aria-valuenow={isEditing ? Math.round(atM / 1000) : undefined}
            title={`${t('stages.marker', { n: index + 1 })} · ${(atM / 1000).toFixed(1)} km`}
            className={`absolute bottom-0 left-0 -translate-x-1/2 flex items-center gap-0.5 h-5 px-1.5 rounded-md bg-stage-marker text-text-inverse text-[10px] font-bold shadow-sm whitespace-nowrap ${
              isEditing ? 'pointer-events-auto cursor-ew-resize touch-none min-h-7 pointer-coarse:min-h-11' : ''
            }`}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={isEditing ? (e) => {
              e.stopPropagation()
              e.currentTarget.setPointerCapture(e.pointerId)
              setDrag({ index, atM })
              setGhost(null)
            } : undefined}
            onPointerMove={isEditing ? (e) => {
              if (drag?.index !== index) return
              setDrag({ index, atM: moveSplit(splits, index, distanceAt(e.clientX), totalM)[index].atM })
            } : undefined}
            onPointerUp={isEditing ? () => {
              if (drag?.index === index) setStages(moveSplit(splits, index, drag.atM, totalM))
              setDrag(null)
            } : undefined}
            onPointerCancel={() => setDrag(null)}
          >
            {t('stages.tag', { n: index + 1 })}
            {isEditing && (
              <button
                type="button"
                aria-label={t('stages.removeSplit', { n: index + 1 })}
                className="-mr-1 w-4 h-4 pointer-coarse:w-7 pointer-coarse:h-7 flex items-center justify-center rounded hover:bg-bg-card/20"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  setStages(splits.filter((_, i) => i !== index))
                }}
              >
                <X size={10} />
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

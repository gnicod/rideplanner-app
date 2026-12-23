import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { CHART_PADDING, NOTE_STRIP_COMPACT, NOTE_STRIP_TOP } from '../../hooks/use-elevation-chart'
import { NOTE_CATEGORIES, POI_CATEGORIES } from '../../config/constants'
import type { POI } from '../../types'
import { POI_ICONS, CATEGORY_TILE } from '../../config/poi-icons'

interface Props {
  notes: POI[]
  /** Visible distance window of the chart, in metres */
  view: { start: number; end: number }
  /** Chart container padding in px (Tailwind px-4 / pt-3) — the canvas starts there */
  inset: { left: number; top: number }
  /** Short canvas: no reserved strip, small dots overlay the top edge of the plot */
  compact?: boolean
}

/** Gap between a dot and its tooltip, and the minimum distance to the viewport edge */
const TOOLTIP_GAP = 8

/**
 * Route note markers in the strip above the elevation plot. HTML rather than canvas so
 * they get real hover/tap targets and a tooltip; the canvas only reserves the strip and
 * draws a faint guide line under each marker.
 *
 * The layer sits above the drag-select stats box (z-20), so the dots stay visible and
 * clickable while a selection is open. The tooltip is portalled and fixed-positioned so
 * the chart's overflow can't clip it: it opens above the dot (over the map) and flips
 * below or clamps to the viewport when it has to.
 */
export function ProfileNoteMarkers({ notes, view, inset, compact = false }: Props) {
  const { t } = useTranslation()
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [pinnedId, setPinnedId] = useState<string | null>(null)
  const layerRef = useRef<HTMLDivElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)

  const span = view.end - view.start
  const visible = span > 0
    ? notes
      .map((n) => ({ n, pct: ((n.distanceAlongRoute - view.start) / span) * 100 }))
      .filter(({ pct }) => pct >= 0 && pct <= 100)
    : []
  const activeId = pinnedId ?? hoverId
  const active = visible.find(({ n }) => n.id === activeId)

  // A pinned tooltip closes on Esc or a click anywhere outside the dots
  useEffect(() => {
    if (!pinnedId) return
    // Touch browsers leave the emulated hover behind, so clear it along with the pin
    const close = () => { setPinnedId(null); setHoverId(null) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    const onDown = (e: PointerEvent) => {
      if (!layerRef.current?.contains(e.target as Node)) close()
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [pinnedId])

  // Place the tooltip in viewport coordinates: above the dot if it fits, else below,
  // and clamped horizontally so it never runs off a phone screen
  const activeKey = active ? `${active.n.id}:${active.pct}` : ''
  useLayoutEffect(() => {
    if (!activeKey) return
    const id = activeKey.slice(0, activeKey.lastIndexOf(':'))
    const dot = layerRef.current?.querySelector<HTMLElement>(`[data-note-id="${CSS.escape(id)}"] [data-dot]`)
    const tip = tipRef.current
    if (!dot || !tip) return
    const d = dot.getBoundingClientRect()
    const tw = tip.offsetWidth
    const th = tip.offsetHeight
    const vw = window.innerWidth
    const vh = window.innerHeight
    const cx = d.left + d.width / 2
    const left = Math.min(Math.max(cx - tw / 2, TOOLTIP_GAP), vw - tw - TOOLTIP_GAP)
    const above = d.top - TOOLTIP_GAP - th
    const below = d.bottom + TOOLTIP_GAP
    const top = above >= TOOLTIP_GAP || below + th > vh - TOOLTIP_GAP
      ? Math.max(above, TOOLTIP_GAP)
      : below
    // Written straight to the node: it is portalled and positioned outside React's layout
    tip.style.left = `${left}px`
    tip.style.top = `${top}px`
    tip.style.visibility = 'visible'
  }, [activeKey])

  if (visible.length === 0) return null

  const typeLabel = (n: POI) => (NOTE_CATEGORIES.includes(n.category) ? t(`notes.types.${n.category}`) : POI_CATEGORIES[n.category].name)
  const stripHeight = compact ? NOTE_STRIP_COMPACT : NOTE_STRIP_TOP

  return (
    <div
      ref={layerRef}
      className="absolute pointer-events-none z-20"
      style={{
        left: inset.left + CHART_PADDING.left,
        top: inset.top,
        // The canvas sits inside the container's horizontal padding (same inset both
        // sides), so the plot is 100% minus both insets and both plot paddings
        width: `calc(100% - ${inset.left * 2 + CHART_PADDING.left + CHART_PADDING.right}px)`,
        height: stripHeight,
      }}
      aria-label={t('notes.onProfile')}
    >
      {visible.map(({ n, pct }) => {
        const Icon = POI_ICONS[n.category]
        return (
          <button
            key={n.id}
            data-note-id={n.id}
            type="button"
            data-testid="note-dot"
            aria-label={`${typeLabel(n)}, ${t('notes.atKm', { km: (n.distanceAlongRoute / 1000).toFixed(1) })}${n.note ? `: ${n.note}` : ''}`}
            aria-expanded={pinnedId === n.id}
            // 28px hit area for a mouse, 44px for a finger; the dot itself stays small
            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-7 h-7 pointer-coarse:w-11 pointer-coarse:h-11 flex items-center justify-center pointer-events-auto cursor-pointer group rounded-full focus-visible:outline-2 focus-visible:outline-accent"
            style={{ left: `${pct}%` }}
            onMouseDown={(e) => e.stopPropagation()}
            onMouseEnter={() => setHoverId(n.id)}
            onMouseLeave={() => setHoverId((id) => (id === n.id ? null : id))}
            onFocus={() => setHoverId(n.id)}
            onBlur={() => setHoverId((id) => (id === n.id ? null : id))}
            onClick={(e) => {
              e.stopPropagation()
              if (pinnedId === n.id) { setPinnedId(null); setHoverId(null); return }
              setPinnedId(n.id)
              ;(window as Window & { __mapFlyTo?: (c: [number, number], z?: number) => void }).__mapFlyTo?.([n.lng, n.lat], 15)
            }}
          >
            <span
              data-dot
              className={`rounded-full border-bg-card shadow-sm flex items-center justify-center leading-none text-bg-card group-hover:scale-125 transition-transform ${CATEGORY_TILE[n.category]} ${
                compact ? 'w-3 h-3 border-[1.5px]' : 'w-[18px] h-[18px] border-2'
              } ${pinnedId === n.id ? 'ring-2 ring-accent' : ''}`}
            >
              {!compact && <Icon size={9} strokeWidth={2.75} aria-hidden="true" />}
            </span>
          </button>
        )
      })}

      {active && createPortal(
        <div
          ref={tipRef}
          role="tooltip"
          className="fixed w-max max-w-[min(240px,calc(100vw-16px))] bg-bg-card/95 border border-border rounded-lg shadow-lg px-2.5 py-1.5 pointer-events-none z-[1050]"
          // Rendered hidden at 0,0 to be measured, then placed by the layout effect
          style={{ left: 0, top: 0, visibility: 'hidden' }}
        >
          <div className="text-label font-medium text-text-muted">
            {typeLabel(active.n)} · <span className="font-mono-data">{t('notes.atKm', { km: (active.n.distanceAlongRoute / 1000).toFixed(1) })}</span>
          </div>
          <div className="text-[12px] leading-snug text-text-main line-clamp-3 break-words">
            {active.n.note || active.n.name}
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}

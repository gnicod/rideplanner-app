import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Plane } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../../store/route-store'
import { finalFlight } from '../../lib/flyover-controls'

const CARD_BTN = 'shrink-0 h-11 inline-flex items-center justify-center gap-1.5 text-text-main text-[12.5px] font-semibold hover:text-accent hover:bg-bg-sunken transition-colors focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 disabled:pointer-events-none'
const MENU_ITEM = 'w-full min-h-11 px-3 rounded-control flex items-center text-left text-[13.5px] font-semibold text-text-main hover:bg-bg-sunken'

/**
 * "Fly over": one tap starts the flight over the whole route (the Layers > Tools entry
 * stays). 44 px. 'card': the desktop profile header, labelled on wide cards, with a chevron
 * for "Final 10 km" (it opens paused: nothing but the whole route autoplays); off during a
 * flight. 'map': the phone's map button column (the sheet header has no 44 px to spare at
 * 360 px without cutting the riding time), gone during a flight; the final 10 km is behind
 * the flight's ⋯ there. Hidden while routing or without a profile
 */
export function FlyButton({ variant, className = '' }: { variant: 'card' | 'map'; className?: string }) {
  const { t } = useTranslation()
  const canFly = useRouteStore((s) => s.elevationData.length > 1 && s.routeCoords.length > 1 && !s.isRouting)
  const flying = useRouteStore((s) => s.isFlyoverActive)
  const totalM = useRouteStore((s) => (s.elevationData.length > 0 ? s.elevationData[s.elevationData.length - 1].distance : 0))
  const startFlyover = useRouteStore((s) => s.startFlyover)
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!canFly || (variant === 'map' && flying)) return null
  const label = t('flyover.fly')

  if (variant === 'map') {
    return (
      <button type="button" data-testid="fly-button" onClick={() => startFlyover()} title={t('flyover.flyTitle')} aria-label={label} className={className}>
        <Plane size={20} aria-hidden="true" />
      </button>
    )
  }

  const final = finalFlight(totalM)
  return (
    <div ref={rootRef} className={`relative shrink-0 flex items-center rounded-control ${className}`}>
      <button
        type="button"
        data-testid="fly-button"
        onClick={() => startFlyover()}
        disabled={flying}
        title={t('flyover.flyTitle')}
        aria-label={label}
        className={`${CARD_BTN} min-w-11 @6xl/card:px-3 ${final ? 'rounded-l-control' : 'rounded-control'}`}
      >
        <Plane size={16} aria-hidden="true" />
        <span className="hidden @6xl/card:inline">{label}</span>
      </button>
      {final && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          disabled={flying}
          aria-label={t('flyover.flyOptions')}
          title={t('flyover.flyOptions')}
          aria-haspopup="menu"
          aria-expanded={open}
          className={`${CARD_BTN} w-11 rounded-r-control text-text-muted`}
        >
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      )}
      {open && final && (
        <div role="menu" aria-label={t('flyover.flyOptions')} className="absolute right-0 top-full mt-1 z-30 w-48 rounded-card border border-border bg-bg-card shadow-2xl p-1.5">
          <button type="button" role="menuitem" className={MENU_ITEM} onClick={() => { setOpen(false); startFlyover() }}>
            {t('flyover.wholeRoute')}
          </button>
          <button type="button" role="menuitem" className={MENU_ITEM} onClick={() => { setOpen(false); startFlyover({ ...final, paused: true }) }}>
            {t('flyover.final10')}
          </button>
        </div>
      )}
    </div>
  )
}

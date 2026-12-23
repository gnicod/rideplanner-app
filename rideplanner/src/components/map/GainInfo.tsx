import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { Info } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useGainMethod } from '../../hooks/use-gain-method'

const POPOVER_W = 256

/** The old D+, muted and struck through, after the new figure ("781 m 912") */
export function GainWas({ previous, className = '' }: { previous: number; className?: string }) {
  const { t } = useTranslation()
  return (
    <s data-testid="route-gain-was" className={`font-sans text-[11px] font-medium text-text-muted ${className}`}>
      <span className="sr-only">{t('elevation.gainWas', { m: previous })}</span>
      <span aria-hidden="true">{previous}</span>
    </s>
  )
}

function popoverStyle(anchor: DOMRect): CSSProperties {
  const left = Math.max(8, Math.min(anchor.left + anchor.width / 2 - POPOVER_W / 2, window.innerWidth - POPOVER_W - 8))
  const below = anchor.bottom + 6
  // Near the bottom of the screen (the phone sheet header), open upwards
  return below + 120 > window.innerHeight
    ? { left, bottom: window.innerHeight - anchor.top + 6, width: POPOVER_W }
    : { left, top: below, width: POPOVER_W }
}

/**
 * The Info tap next to the Gain figure: one sentence on the method, plus "New method, 30 Sep"
 * while a saved route's lower D+ is shown against its old figure
 */
export function GainInfo({ size = 13 }: { size?: number }) {
  const { t } = useTranslation()
  const { note, previous } = useGainMethod()
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const id = useId()
  const close = useCallback(() => setAnchor(null), [])

  useEffect(() => {
    if (!anchor) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      if (panel.current?.contains(target) || button.current?.contains(target)) return
      close()
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('resize', close)
    }
  }, [anchor, close])

  return (
    <>
      <button
        ref={button}
        type="button"
        data-testid="gain-info"
        aria-label={t('elevation.gainInfoLabel')}
        aria-expanded={anchor !== null}
        aria-controls={anchor ? id : undefined}
        onClick={(e) => {
          e.stopPropagation()
          setAnchor(anchor ? null : e.currentTarget.getBoundingClientRect())
        }}
        className="shrink-0 -m-1.5 p-1.5 inline-flex items-center justify-center rounded-full text-text-muted hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
      >
        <Info size={size} strokeWidth={2} aria-hidden="true" />
      </button>
      {anchor && createPortal(
        <div
          ref={panel}
          id={id}
          role="dialog"
          aria-label={t('elevation.gainInfoLabel')}
          data-testid="gain-info-popover"
          style={popoverStyle(anchor)}
          className="fixed z-[60] rounded-control border border-border bg-bg-card shadow-lg px-3 py-2.5 text-[12.5px] leading-snug font-sans font-normal text-text-main whitespace-normal"
        >
          {previous !== null && <p className="font-semibold mb-1">{t('elevation.gainNewMethod')}</p>}
          <p>{note}</p>
        </div>,
        document.body,
      )}
    </>
  )
}

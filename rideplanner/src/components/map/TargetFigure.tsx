import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ElementType, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useTargets } from '../../store/target-store'
import { formatGap, formatTarget, parseTargetInput, targetCheck, type TargetCheck, type TargetKind } from '../../lib/target-check'
import { useVisualViewport } from '../../hooks/use-visual-viewport'

// The target check lives on the figures themselves (Camille, sessions 12-13): tap distance,
// D+ or riding time to set a target; the figure then reads "2140 m · target 2500 (−360)".
// The gap is muted and uncoloured: being under or over a target is not a danger

const POPOVER_W = 272
const POPOVER_H = 200
/** The muted gap chip under a figure: neutral, never red or green */
const CHIP = 'h-4 px-1.5 rounded-full bg-bg-sunken font-sans text-[10.5px] leading-4 font-semibold text-text-muted whitespace-nowrap'

/** The figure's check against the rider's target, from the figure as shown (target units) */
function useTargetCheck(kind: TargetKind, shown: number | null): TargetCheck {
  const target = useTargets((s) => s.targets[kind])
  return targetCheck(kind, shown, target)
}

/** The sentence a screen reader hears for a set target. No data: "Gain no data, target 3000" */
function useTargetAria(kind: TargetKind, check: TargetCheck, figure: string, title: string): string | undefined {
  const { t } = useTranslation()
  if (check.state === 'none') return undefined
  const target = formatTarget(kind, check.target)
  return check.state === 'nodata'
    ? t('target.ariaNoData', { title, target })
    : t('target.aria', { figure, target, gap: formatGap(kind, check.gap) })
}

interface TargetFigureProps {
  kind: TargetKind
  /** The figure as shown, in target units (km, m, minutes); null = no figure (no data) */
  shown: number | null
  /** "Gain 2140 m": the figure in words, for the accessible name */
  figure: string
  /** Dock header (popover) or phone peek row (sheet, chip under the figure) */
  variant: 'dock' | 'phone'
  icon?: ElementType
  /** The figure itself (value + unit), as the header drew it */
  children: ReactNode
  /** After the figure, outside the button (the Gain Info tap, the old D+) */
  extra?: ReactNode
  /** Phone: another figure in the row has a chip, so keep the numbers on one line */
  reserveChip?: boolean
  className?: string
  title: string
}

/** A header figure that opens its target editor, with the target and gap after it */
export function TargetFigure({ kind, shown, figure, variant, icon: Icon, children, extra, reserveChip = false, className = '', title }: TargetFigureProps) {
  const { t } = useTranslation()
  const check = useTargetCheck(kind, shown)
  const aria = useTargetAria(kind, check, figure, title)
  const [anchor, setAnchor] = useState<DOMRect | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => {
    setAnchor(null)
    button.current?.focus()
  }, [])
  const phone = variant === 'phone'
  const gap = check.state === 'set' ? formatGap(kind, check.gap) : check.state === 'nodata' ? t('target.noData') : null

  return (
    <span className={`items-center gap-1 ${className || 'inline-flex'}`}>
      <button
        ref={button}
        type="button"
        data-testid={`target-open-${kind}`}
        aria-haspopup="dialog"
        aria-expanded={anchor !== null}
        aria-label={aria}
        title={t(`target.open.${kind}`)}
        onClick={(e) => {
          e.stopPropagation()
          setAnchor(anchor ? null : e.currentTarget.getBoundingClientRect())
        }}
        className={phone
          ? 'h-11 flex flex-col items-start justify-center gap-0.5 rounded-md text-left whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40'
          : 'inline-flex items-center -mx-1 px-1 py-0.5 min-h-8 rounded-md whitespace-nowrap hover:bg-bg-sunken focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 transition-colors'}
      >
        {phone ? (
          <>
            <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
              {Icon && <Icon size={14} strokeWidth={2.25} className="text-text-muted" aria-hidden="true" />}
              {!aria && <span className="sr-only">{title}</span>}
              {children}
            </span>
            {gap !== null
              ? <span data-testid={`target-chip-${kind}`} aria-hidden="true" className={CHIP}>{gap}</span>
              : reserveChip && <span className="h-4" aria-hidden="true" />}
          </>
        ) : (
          // Wide cards: "764 m · target 864 (−100)" on one line. Elsewhere the header has no
          // room for words: the gap is a chip under the figure, like on phones
          <span className="flex flex-col items-start gap-0.5 @7xl/card:flex-row @7xl/card:items-center @7xl/card:gap-1">
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              {Icon && <Icon size={14} strokeWidth={2.25} className="text-text-muted" aria-hidden="true" />}
              {!aria && <span className="sr-only">{title}</span>}
              {children}
            </span>
            {check.state !== 'none' ? (
              <span data-testid={`target-suffix-${kind}`} aria-hidden="true" className="contents">
                <span data-testid={`target-words-${kind}`} className="hidden @7xl/card:inline font-sans text-[12px] font-medium text-text-muted whitespace-nowrap">
                  {'· '}{t('target.word')} {formatTarget(kind, check.target)}{' '}
                  {check.state === 'set' ? `(${gap})` : `· ${gap}`}
                </span>
                <span data-testid={`target-chip-${kind}`} className={`${CHIP} @7xl/card:hidden`}>{gap}</span>
              </span>
            ) : reserveChip && <span className="h-4 @7xl/card:hidden" aria-hidden="true" />}
          </span>
        )}
      </button>
      {extra}
      {anchor && createPortal(
        <TargetEditor kind={kind} anchor={anchor} phone={phone} trigger={button} onClose={close} />,
        document.body,
      )}
    </span>
  )
}

function popoverStyle(anchor: DOMRect): CSSProperties {
  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - POPOVER_W - 8))
  const below = anchor.bottom + 6
  // The dock sits low on the screen: open upwards when there is no room below
  return below + POPOVER_H > window.innerHeight
    ? { left, bottom: window.innerHeight - anchor.top + 6, width: POPOVER_W }
    : { left, top: below, width: POPOVER_W }
}

/** Target D+ (or distance, time): a number, Save and Clear. Popover on desktop, sheet on phones */
function TargetEditor({ kind, anchor, phone, trigger, onClose }: {
  kind: TargetKind
  anchor: DOMRect
  phone: boolean
  trigger: React.RefObject<HTMLButtonElement | null>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const target = useTargets((s) => s.targets[kind])
  const setTarget = useTargets((s) => s.setTarget)
  const [main, setMain] = useState(() => (target === null ? '' : kind === 'time' ? String(Math.floor(target / 60)) : String(target)))
  const [minutes, setMinutes] = useState(() => (target === null || kind !== 'time' ? '' : String(target % 60)))
  const [invalid, setInvalid] = useState(false)
  const panel = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
  const viewport = useVisualViewport()

  useEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node | null
      // The figure's own tap toggles it: leave that one to its click
      if (panel.current?.contains(target) || trigger.current?.contains(target)) return
      onClose()
    }
    window.addEventListener('keydown', onKey)
    // The phone sheet has its own scrim; the popover closes on any tap outside it
    if (!phone) document.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [onClose, phone, trigger])

  const save = () => {
    const value = parseTargetInput(kind, main, minutes)
    if (value === 'invalid') {
      setInvalid(true)
      return
    }
    setTarget(kind, value)
    onClose()
  }
  const clear = () => {
    setTarget(kind, null)
    onClose()
  }

  const label = t(`target.label.${kind}`)
  const field = 'min-w-0 h-11 sm:h-9 px-3 rounded-control border border-border bg-bg-main text-text-main text-base sm:text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-accent/50'
  const unit = 'shrink-0 text-[12.5px] font-medium text-text-muted'
  const onEnter = (e: React.KeyboardEvent) => { if (e.key === 'Enter') save() }

  const body = (
    <div className="flex flex-col gap-1.5">
      {/* The phone sheet's title already says it */}
      <label htmlFor={`${id}-main`} className={phone ? 'sr-only' : 'text-[12.5px] font-semibold text-text-main'}>{label}</label>
      <div className="flex items-center gap-2">
        <input
          ref={input}
          id={`${id}-main`}
          data-testid="target-input"
          type="number"
          inputMode={kind === 'distance' ? 'decimal' : 'numeric'}
          min={0}
          step={kind === 'distance' ? 0.1 : 1}
          value={main}
          onChange={(e) => { setMain(e.target.value); setInvalid(false) }}
          onKeyDown={onEnter}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? `${id}-error` : `${id}-hint`}
          className={`${field} ${kind === 'time' ? 'w-20' : 'flex-1'}`}
        />
        <span className={unit}>{kind === 'distance' ? 'km' : kind === 'gain' ? 'm' : t('target.hours')}</span>
        {kind === 'time' && (
          <>
            <input
              id={`${id}-min`}
              data-testid="target-input-minutes"
              type="number"
              inputMode="numeric"
              min={0}
              max={59}
              step={1}
              aria-label={`${label} (${t('target.minutes')})`}
              value={minutes}
              onChange={(e) => { setMinutes(e.target.value); setInvalid(false) }}
              onKeyDown={onEnter}
              className={`${field} w-20`}
            />
            <span className={unit}>{t('target.minutes')}</span>
          </>
        )}
      </div>
      {invalid
        ? <p id={`${id}-error`} role="alert" className="text-[12px] text-danger">{t('target.invalid')}</p>
        : <p id={`${id}-hint`} className="text-[12px] leading-snug text-text-muted">{t('target.hint')}</p>}
    </div>
  )

  const buttons = (
    <>
      <button
        type="button"
        data-testid="target-clear"
        onClick={clear}
        disabled={target === null}
        className="min-h-11 sm:min-h-9 px-4 rounded-control border border-border text-text-main text-sm font-medium hover:bg-bg-sunken disabled:opacity-50 disabled:hover:bg-transparent transition-colors"
      >
        {t('target.clear')}
      </button>
      <button
        type="button"
        data-testid="target-save"
        onClick={save}
        className="flex-1 min-h-11 sm:min-h-9 px-4 rounded-control bg-accent text-accent-foreground text-sm font-semibold hover:bg-accent-hover transition-colors"
      >
        {t('target.save')}
      </button>
    </>
  )

  if (!phone) {
    return (
      <div
        ref={panel}
        role="dialog"
        aria-label={label}
        data-testid="target-editor"
        style={popoverStyle(anchor)}
        className="fixed z-[60] flex flex-col gap-3 rounded-card border border-border bg-bg-card shadow-lg p-3 font-sans font-normal whitespace-normal"
      >
        {body}
        <div className="flex gap-2">{buttons}</div>
      </div>
    )
  }

  // Phone: a small sheet over the ride sheet, its Save and Clear in a sticky footer that
  // stays above the keyboard
  return (
    <div
      className="fixed inset-x-0 top-0 h-dvh z-[1100] flex items-end justify-center"
      style={viewport ? { top: viewport.top, height: viewport.height } : undefined}
    >
      <div className="absolute inset-0 bg-scrim/45" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        data-testid="target-editor"
        className="relative w-full max-h-full flex flex-col bg-bg-card border-t border-border rounded-t-2xl shadow-2xl font-sans font-normal whitespace-normal"
      >
        <div className="flex items-center justify-between gap-2 pl-5 pr-3 pt-2 shrink-0">
          <h2 className="text-base font-semibold text-text-main truncate">{label}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('target.close')}
            className="w-11 h-11 flex items-center justify-center rounded-lg text-text-muted hover:text-text-main hover:bg-bg-sunken transition-colors"
          >
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pb-3">{body}</div>
        <div data-testid="target-footer" className="sticky bottom-0 flex gap-2 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-border bg-bg-card shrink-0">
          {buttons}
        </div>
      </div>
    </div>
  )
}

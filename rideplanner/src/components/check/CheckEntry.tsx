import { RAIL_BUTTON } from '../ui/styles'
import { hasSample } from '../../lib/check-sample'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { FileUp, ShieldCheck } from 'lucide-react'
import { droppedRouteFile, useCheckFile, useCheckPicker, useCheckSample } from '../../hooks/use-check-file'
import { useRouteStore } from '../../store/route-store'

/**
 * Drop a GPX on it to check the route. `children` is the drop area; it highlights while a
 * file is over it
 */
export function CheckDropArea({ children, className = '', onDropped }: { children: (over: boolean) => ReactNode; className?: string; onDropped?: () => void }) {
  const checkFile = useCheckFile()
  const addToast = useRouteStore((s) => s.addToast)
  const { t } = useTranslation()
  const [over, setOver] = useState(false)
  return (
    <div
      data-testid="check-drop"
      className={className}
      onDragOver={(e) => {
        if (!Array.from(e.dataTransfer.types).includes('Files')) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false) }}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const file = droppedRouteFile(e)
        onDropped?.()
        if (file) void checkFile(file)
        else addToast(t('check.notARoute'), 'error')
      }}
    >
      {children(over)}
    </div>
  )
}

/**
 * "Try a sample": the check on our bundled sample route (lib/check-sample), for a visitor
 * without a file. `wide` fills its row (the rail's Check panel); else a pill beside a row
 * (`short`: one word, for the phone start sheet)
 */
export function CheckSampleButton({ testId, wide = false, short = false, onPicked }: { testId: string; wide?: boolean; short?: boolean; onPicked?: () => void }) {
  const { t } = useTranslation()
  const checkSample = useCheckSample()
  if (!hasSample) return null
  return (
    <button
      type="button"
      data-testid={testId}
      // The short word ("Sample") keeps the phone start row to two lines at 360 px; the full
      // name holds it (label in name)
      aria-label={short ? t('check.trySample') : undefined}
      onClick={() => { onPicked?.(); void checkSample() }}
      className={short
        // A link-style word: narrow, still a 44 px target
        ? 'shrink-0 min-h-11 min-w-11 inline-flex items-center justify-center px-2 rounded-control text-[13px] font-semibold text-accent underline underline-offset-2 hover:bg-accent-soft transition-colors'
        : `${wide ? 'w-full justify-center' : 'shrink-0'} min-h-11 inline-flex items-center px-3.5 rounded-full border border-border bg-bg-card text-[13px] font-semibold text-text-main hover:border-accent/60 hover:text-accent transition-colors`}
    >
      {t(short ? 'check.sampleShort' : 'check.trySample')}
    </button>
  )
}

/**
 * "Check" in the panel rail: a small panel beside it to pick a file (or drop one on it), or
 * try the sample. The card then opens on the map
 */
export function CheckRailButton() {
  const { t } = useTranslation()
  const { pick, input } = useCheckPicker()
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const full = t('check.menu')
  const short = t('toolbar.rail.check')

  // Closes on Escape and on a press outside it
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    const onDown = (e: PointerEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false) }
    window.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open])

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        data-testid="rail-check"
        className={RAIL_BUTTON}
        onClick={() => setOpen((o) => !o)}
        title={full}
        aria-label={full.toLowerCase().includes(short.toLowerCase()) ? full : `${short}, ${full}`}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <ShieldCheck size={20} />
        <span className="text-xs leading-none max-w-full truncate px-0.5" aria-hidden="true">{short}</span>
      </button>
      {open && (
        <CheckDropArea className="absolute left-full top-0 ml-2 z-[60]" onDropped={() => setOpen(false)}>
          {(over) => (
            <div
              role="dialog"
              aria-label={full}
              data-testid="rail-check-panel"
              className={`w-72 p-3 flex flex-col gap-2 rounded-2xl border bg-bg-card shadow-2xl ${over ? 'border-accent ring-2 ring-accent' : 'border-border'}`}
            >
              <h2 className="font-display text-[18px] font-semibold leading-tight text-text-main">{full}</h2>
              <p className="text-[12.5px] leading-snug text-text-muted">{t('start.checkHint')}</p>
              <button
                type="button"
                data-testid="rail-check-pick"
                onClick={() => { setOpen(false); pick() }}
                className="w-full min-h-11 inline-flex items-center justify-center gap-2 px-4 rounded-control bg-accent text-accent-foreground text-[14px] font-bold hover:bg-accent-hover"
              >
                <FileUp size={16} />
                {t('check.pickFile')}
              </button>
              <CheckSampleButton testId="rail-check-sample" wide onPicked={() => setOpen(false)} />
            </div>
          )}
        </CheckDropArea>
      )}
      {input}
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import { Flag } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { MARK_NOTES, type MarkNote } from '../../lib/ride-telemetry'
import { STRIP_BTN } from './strip-style'

const NOTE_KEY: Record<MarkNote, string> = {
  'black box': 'rideApp.markBlackBox',
  'inside terrain': 'rideApp.markInsideTerrain',
  'missing trees': 'rideApp.markMissingTrees',
  other: 'rideApp.markOther',
}

/**
 * RT1: the Mark button beside pause. One tap opens four chips; a chip sends "something is wrong
 * here" with the last 30 s of figures and a small picture of the frame (use-ride-telemetry.ts)
 */
export function RideMark({ onMark }: { onMark: (note: MarkNote) => Promise<boolean> }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [said, setSaid] = useState<'sent' | null>(null)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const pick = async (note: MarkNote) => {
    setOpen(false)
    const ok = await onMark(note)
    if (!ok) return
    setSaid('sent')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setSaid(null), 2500)
  }
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={t('rideApp.markButton')}
        title={t('rideApp.markButton')}
        className={STRIP_BTN}
        data-testid="ride-mark"
      >
        <Flag size={20} aria-hidden="true" />
      </button>
      {open && (
        <div role="group" aria-label={t('rideApp.markTitle')} className="absolute bottom-full left-0 mb-2 flex w-64 flex-wrap gap-2 rounded-xl bg-black/85 p-2 text-white" data-testid="ride-mark-chips">
          {MARK_NOTES.map((n) => (
            <button key={n} type="button" onClick={() => void pick(n)} className="min-h-11 rounded-full bg-white/15 px-3 text-[14px] font-semibold hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-white" data-testid={`ride-mark-${n.replace(' ', '-')}`}>
              {t(NOTE_KEY[n])}
            </button>
          ))}
        </div>
      )}
      <span role="status" className="sr-only">{said === 'sent' ? t('rideApp.markSent') : ''}</span>
      {said === 'sent' && <span aria-hidden="true" className="absolute bottom-full left-0 mb-2 whitespace-nowrap rounded-full bg-black/85 px-3 py-1 text-[13px] font-semibold text-white">{t('rideApp.markSent')}</span>}
    </div>
  )
}

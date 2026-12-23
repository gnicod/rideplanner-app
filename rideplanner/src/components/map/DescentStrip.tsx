import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import type { KmBlock } from '../../lib/climbs'
import { signedGrade } from '../../lib/descents'
import { DESCENT, descentStep, isDarkTheme } from '../../config/palette'

function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  return () => observer.disconnect()
}

/** A block never gets narrower than this: the signed figure has to fit. Long descents scroll */
const MIN_BLOCK_PX = 26

interface Props {
  blocks: KmBlock[]
  /** The steepest 500 m (km from the start), outlined; null draws no outline */
  steepest: { start: number; end: number } | null
  /** Start (km) of the picked block */
  picked: number | null
  onPick: (block: KmBlock) => void
}

/**
 * The descent's gradient per block in a slate ramp with signed figures ("−8"), the steepest
 * 500 m outlined in ink. Each block is a button: picking it shows the stretch on the map.
 * Blocks keep their true proportions; a long descent scrolls sideways rather than squash
 */
export function DescentStrip({ blocks, steepest, picked, onPick }: Props) {
  const { t } = useTranslation()
  const dark = useSyncExternalStore(subscribeTheme, isDarkTheme, () => false)
  if (blocks.length === 0) return null
  const ramp = DESCENT[dark ? 'dark' : 'light']
  const from = blocks[0].start
  const span = Math.max(0.001, blocks[blocks.length - 1].end - from)
  const unit = blocks[0].end - blocks[0].start
  // Enough width for every block to hold its figure, never less than the card
  const minWidth = Math.ceil((span / Math.max(0.1, unit)) * MIN_BLOCK_PX)
  const pct = (km: number) => ((km - from) / span) * 100
  const markLeft = steepest ? Math.max(0, Math.min(100, pct(steepest.start))) : 0
  const markWidth = steepest ? Math.max(1.5, Math.min(100 - markLeft, pct(steepest.end) - pct(steepest.start))) : 0
  const describe = (b: KmBlock) =>
    t('descent.block', { from: b.start.toFixed(1), to: b.end.toFixed(1), grade: signedGrade(b.grad, 1) })

  return (
    <div className="w-full overflow-x-auto overscroll-x-contain [scrollbar-width:thin] pb-0.5">
      <div
        role="group"
        aria-label={t('descent.strip')}
        data-testid="descent-strip"
        data-blocks={blocks.length}
        className="relative flex h-6 py-0.5"
        style={{ width: `max(100%, ${minWidth}px)` }}
      >
        {blocks.map((b) => {
          const step = descentStep(b.grad)
          const isPicked = picked !== null && Math.abs(picked - b.start) < 1e-6
          return (
            <button
              key={b.start}
              type="button"
              data-testid="descent-block"
              data-start={b.start.toFixed(3)}
              aria-pressed={isPicked}
              title={describe(b)}
              aria-label={describe(b)}
              onClick={() => onPick(b)}
              className={`h-full shrink-0 flex items-center justify-center border-r border-bg-card/70 last:border-r-0 first:rounded-l-md last:rounded-r-md text-[10px] font-semibold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-main focus-visible:z-10 ${
                isPicked ? 'ring-2 ring-inset ring-text-main' : ''
              }`}
              style={{
                width: `${((b.end - b.start) / span) * 100}%`,
                background: step < 0 ? ramp.rise : ramp.steps[step],
                color: step < 0 ? ramp.riseText : ramp.text[step],
              }}
            >
              {signedGrade(b.grad)}
            </button>
          )
        })}
        {steepest && (
          <span
            data-testid="descent-steepest-outline"
            aria-hidden="true"
            className="absolute inset-y-0 rounded-[5px] border-2 border-text-main pointer-events-none"
            style={{ left: `${markLeft}%`, width: `${markWidth}%` }}
          />
        )}
      </div>
    </div>
  )
}

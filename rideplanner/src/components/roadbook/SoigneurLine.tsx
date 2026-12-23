import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatPrintClock as formatClock, formatPrintDayClock as formatDayClock } from '../../lib/ride-eta'
import { MARGIN_CHOICES, parseMargin, parseShift, SHIFT_CHOICES, signedMinutes, type SoigneurWindow } from '../../lib/soigneur'
import { setSoigneurMargin, setSoigneurShift } from '../../hooks/use-soigneur'

interface SoigneurLineProps {
  window: SoigneurWindow | null
  /** The start of the note's day, null until a start time is set */
  start: Date | null
  /** Day 2+: say which day the start is */
  showDay: boolean
  margin: number
  readOnly: boolean
  /** Opens the departure popover, anchored on the clicked button */
  onStart: (anchor: DOMRect) => void
}

const INPUT_BUTTON = 'underline decoration-dotted underline-offset-2 hover:text-ink pointer-coarse:min-h-11 print:min-h-0 print:no-underline'
const CHIP = 'min-h-11 sm:min-h-8 px-3 rounded-full border text-[12px] font-semibold tabular-nums'
const CHIP_ON = 'bg-ink text-paper border-ink'
const CHIP_OFF = 'border-ink/35 hover:bg-ink/5'
const FIELD = 'min-h-11 sm:min-h-8 w-16 px-2 rounded-lg border border-ink/35 bg-paper text-[12px] tabular-nums'

/**
 * The race shift in the Notes header: a filled ink chip, on screen and on paper, so a
 * shifted window is never printed by mistake. Nothing while the race is on schedule
 */
export function SoigneurShiftChip({ shift }: { shift: number }) {
  const { t } = useTranslation()
  if (!shift) return null
  return (
    <span
      data-testid="soigneur-shift-chip"
      title={t('soigneur.shiftLabel')}
      className="inline-flex items-center px-2 py-px rounded-full bg-ink text-paper font-sans text-[7.5pt] font-bold tabular-nums leading-[1.4] whitespace-nowrap"
    >
      {t('soigneur.shiftedChip', { min: signedMinutes(shift) })}
    </span>
  )
}

/**
 * A minutes field that applies on Enter or blur, through `parse`. `signed`: a text field, since
 * phone number pads have no minus key
 */
function CustomField({ testId, label, placeholder, parse, onApply, signed = false }: {
  signed?: boolean
  testId: string
  label: string
  placeholder: string
  parse: (v: string) => number | null
  onApply: (value: number, viaEnter: boolean) => void
}) {
  const [value, setValue] = useState('')
  return (
    <input
      type={signed ? 'text' : 'number'}
      inputMode={signed ? 'text' : 'numeric'}
      {...(signed ? {} : { min: 0, max: 60, step: 1 })}
      data-testid={testId}
      aria-label={label}
      placeholder={placeholder}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return
        const n = parse(value)
        if (n !== null) { onApply(n, true); setValue('') }
      }}
      onBlur={() => {
        const n = parse(value)
        if (n !== null) onApply(n, false)
        setValue('')
      }}
      className={FIELD}
    />
  )
}

/**
 * The soigneur window under a feed or meeting note: "Bottles ready by 13:40 · peloton
 * passes 13:50–14:10 (est.) · car leaves 14:40", then the start, margin and race shift it
 * comes from. Always an estimate: on screen the muted "(est.)", on paper a boxed ink "EST."
 * leads the line, so a greyscale copy can't pass it for a timetable
 */
export function SoigneurLine({ window: w, start, showDay, margin, readOnly, onStart }: SoigneurLineProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  if (!start || !w) {
    if (readOnly) return null
    return (
      <span className="block print:hidden">
        <button
          type="button"
          data-soigneur-start
          data-testid="soigneur-set-start"
          onClick={(e) => onStart(e.currentTarget.getBoundingClientRect())}
          className={`text-[7.5pt] text-ink/75 ${INPUT_BUTTON}`}
        >
          {t('soigneur.setStart')}
        </button>
      </span>
    )
  }

  const startText = showDay ? formatDayClock(start) : formatClock(start)
  const shift = w.shiftMin
  const shiftText = shift ? t('soigneur.shifted', { min: signedMinutes(shift) }) : t('soigneur.onSchedule')
  const pickMargin = (value: number) => {
    setSoigneurMargin(value)
    setOpen(false)
  }
  const pickShift = (value: number, close = true) => {
    setSoigneurShift(value)
    if (close) setOpen(false)
  }

  return (
    <span className="block mt-0.5 whitespace-normal">
      <span data-testid="soigneur-window" title={t('soigneur.hint')} className="block font-display text-[8.5pt] font-semibold tabular-nums">
        {/* Paper only: the estimate flag first, boxed, bold, in ink */}
        <span
          data-testid="soigneur-est-print"
          aria-hidden="true"
          className="hidden print:inline-block mr-1 px-[3px] border-[1.5px] border-ink rounded-[2px] font-sans text-[7pt] font-extrabold leading-[1.15] tracking-[0.02em] text-ink align-[0.5px]"
        >
          {t('soigneur.estTag')}
        </span>
        {t('soigneur.readyBy', { time: formatClock(w.readyBy) })}
        {' · '}
        {t('soigneur.passes', { from: formatClock(w.early), to: formatClock(w.late) })}
        {' '}
        <span data-testid="soigneur-est" className="font-sans font-normal text-ink/60 print:hidden">{t('soigneur.est')}</span>
        {' · '}
        {t('soigneur.carLeaves', { time: formatClock(w.carLeaves) })}
      </span>
      <span data-testid="soigneur-inputs" className="block text-[7pt] text-ink/70" title={readOnly ? t('soigneur.readOnly') : undefined}>
        {readOnly
          ? `${t('soigneur.fromStart', { time: startText })} · ${t('soigneur.margin', { min: margin })}`
          : (
            <>
              <button
                type="button"
                data-soigneur-start
                data-testid="soigneur-start"
                aria-label={`${t('soigneur.startLabel')}: ${startText}`}
                onClick={(e) => onStart(e.currentTarget.getBoundingClientRect())}
                className={INPUT_BUTTON}
              >
                {t('soigneur.fromStart', { time: startText })}
              </button>
              {' · '}
              <button
                type="button"
                data-testid="soigneur-margin"
                aria-expanded={open}
                aria-label={`${t('soigneur.marginLabel')}: ${t('soigneur.margin', { min: margin })}`}
                onClick={() => setOpen((o) => !o)}
                className={INPUT_BUTTON}
              >
                {t('soigneur.margin', { min: margin })}
              </button>
            </>
          )}
        {/* The race shift: a read-only viewer may set it too (it stays on their device). On
            schedule it isn't printed; shifted, it is, in ink */}
        <span className={shift ? '' : 'print:hidden'}>
          {' · '}
          <button
            type="button"
            data-testid="soigneur-shift"
            aria-expanded={open}
            aria-label={`${t('soigneur.shiftLabel')}: ${shiftText}`}
            onClick={() => setOpen((o) => !o)}
            className={`${INPUT_BUTTON} ${shift ? 'font-semibold text-ink print:font-bold' : ''}`}
          >
            {shiftText}
          </button>
        </span>
      </span>
      {open && (
        <span className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1.5 print:hidden">
          {!readOnly && (
            <span role="group" aria-label={t('soigneur.marginChoices')} className="flex flex-wrap items-center gap-1.5">
              {MARGIN_CHOICES.map((m) => (
                <button
                  key={m}
                  type="button"
                  data-testid={`soigneur-margin-${m}`}
                  aria-pressed={margin === m}
                  onClick={() => pickMargin(m)}
                  className={`${CHIP} ${margin === m ? CHIP_ON : CHIP_OFF}`}
                >
                  {t('soigneur.marginChip', { min: m })}
                </button>
              ))}
              <CustomField
                testId="soigneur-margin-custom"
                label={t('soigneur.marginCustom')}
                placeholder={String(margin)}
                parse={parseMargin}
                onApply={(v, viaEnter) => (viaEnter ? pickMargin(v) : setSoigneurMargin(v))}
              />
            </span>
          )}
          <span role="group" aria-label={t('soigneur.shiftChoices')} className="flex flex-wrap items-center gap-1.5">
            {SHIFT_CHOICES.map((m) => (
              <button
                key={m}
                type="button"
                data-testid={`soigneur-shift-${m < 0 ? 'minus' : 'plus'}${Math.abs(m)}`}
                aria-pressed={shift === m}
                aria-label={t(m < 0 ? 'soigneur.shiftEarly' : 'soigneur.shiftLate', { min: Math.abs(m) })}
                // Tapping the chip that is on puts the race back on schedule
                onClick={() => pickShift(shift === m ? 0 : m)}
                className={`${CHIP} ${shift === m ? CHIP_ON : CHIP_OFF}`}
              >
                {t('soigneur.shiftChip', { min: signedMinutes(m) })}
              </button>
            ))}
            <CustomField
              testId="soigneur-shift-custom"
              signed
              label={t('soigneur.shiftCustom')}
              placeholder={signedMinutes(shift)}
              parse={parseShift}
              onApply={(v, viaEnter) => pickShift(v, viaEnter)}
            />
          </span>
        </span>
      )}
    </span>
  )
}

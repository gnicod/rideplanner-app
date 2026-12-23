import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Clock3, Gauge, Zap } from 'lucide-react'
import { stepScale, zoneColor } from '../../lib/indoor/erg-workout'
import { profileTargets, type ProfileStep } from '../../lib/indoor/profile-step'

interface ProfileProps {
  steps: readonly ProfileStep[]
  ftp?: number | null
  scale?: number
  easedStep?: number
  progress?: number
  className?: string
  testId?: string
  /** The library thumbnail is already inside the button that opens the full workout. */
  thumbnail?: boolean
}

/** Each interval owns its whole column, including the space above a short bar. */
export function WorkoutProfile({ steps, ftp, scale = 1, easedStep, progress, className = 'h-16', testId, thumbnail }: ProfileProps) {
  const { t } = useTranslation()
  const chart = useRef<SVGSVGElement>(null)
  const [active, setActive] = useState<{ i: number; rect: DOMRect } | null>(null)
  const open = active !== null
  useEffect(() => {
    if (!open) return
    const hide = () => setActive(null)
    const outside = (e: PointerEvent) => { if (!chart.current?.contains(e.target as Node)) hide() }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') hide() }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
    }
  }, [open])

  const timed = steps.filter(s => s.durationSec > 0)
  const boundaries = [0]
  for (const step of timed) boundaries.push(boundaries[boundaries.length - 1] + step.durationSec)
  const total = boundaries[timed.length]
  if (!total) return null
  const top = Math.max(1.2, ...timed.map(s => Math.max(s.powerStart, s.powerEnd)))
  const y = (p: number) => 100 - Math.max(4, (p / top) * 100)
  const show = (i: number) => {
    if (chart.current && active?.i !== i) setActive({ i, rect: chart.current.getBoundingClientRect() })
  }
  const i = active && active.i < timed.length ? active.i : 0
  const step = timed[i]
  const targets = profileTargets(step, ftp, step.index === easedStep ? stepScale(scale, -1) : scale)
  const power = targets.power ?? t('indoor.wkStepFreeride')
  const cadence = targets.cadence ?? t('indoor.freeCadence')
  const center = (boundaries[i] + step.durationSec / 2) / total

  const blocks = timed.map((s, j) => {
    const w = (s.durationSec / total) * 1000
    const x = (boundaries[j] / total) * 1000
    const free = s.kind === 'freeride'
    const pts = `${x},100 ${x},${free ? 82 : y(s.powerStart)} ${x + w},${free ? 82 : y(s.powerEnd)} ${x + w},100`
    return <g key={s.index} onPointerEnter={e => { if (e.pointerType !== 'touch') show(j) }}
      onPointerDown={e => { if (!thumbnail && e.pointerType === 'touch') show(j) }}>
      <polygon points={pts} fill={free ? '#9ca3af' : zoneColor((s.powerStart + s.powerEnd) / 2)}
        fillOpacity={free ? 0.35 : 0.9} stroke={active?.i === j ? 'var(--color-accent)' : 'var(--color-bg-main, #fff)'}
        strokeWidth={active?.i === j ? 2.5 : 1.5} vectorEffect="non-scaling-stroke" />
      <rect x={x} width={w} height="100" fill="transparent" />
    </g>
  })
  return <>
    <svg ref={chart} role={thumbnail ? 'img' : 'slider'} tabIndex={thumbnail ? undefined : 0}
      aria-label={t('indoor.wkProfile')}
      {...!thumbnail && { 'aria-valuemin': 1, 'aria-valuemax': timed.length, 'aria-valuenow': i + 1,
        'aria-valuetext': [power, cadence, targets.duration].join(', ') }}
      onFocus={e => { if (!thumbnail && e.currentTarget.matches(':focus-visible')) show(i) }}
      onBlur={() => setActive(null)}
      onPointerLeave={e => { if (e.pointerType !== 'touch') setActive(null) }}
      onKeyDown={e => {
        if (thumbnail) return
        const next = new Map([['ArrowRight', i + 1], ['ArrowUp', i + 1], ['ArrowLeft', i - 1], ['ArrowDown', i - 1],
          ['Home', 0], ['End', timed.length - 1]]).get(e.key)
        if (next === undefined) return
        e.preventDefault()
        e.stopPropagation()
        show(Math.max(0, Math.min(timed.length - 1, next)))
      }}
      viewBox="0 0 1000 100" preserveAspectRatio="none" className={`w-full ${className} pointer-events-auto rounded-md bg-bg-sunken focus-visible:outline-2 focus-visible:outline-accent`} data-testid={testId}>
      {blocks}
      {progress !== undefined && <line pointerEvents="none" x1={progress * 1000} x2={progress * 1000} y1={0} y2={100} stroke="currentColor" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />}
    </svg>
    {active && createPortal(
      <div role="tooltip" className="pointer-events-none fixed z-[9999] flex w-max max-w-[calc(100vw-16px)] flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-control border border-border-strong bg-bg-card px-3 py-2 text-[13px] font-semibold tabular-nums text-text-main shadow-float"
        style={{
          left: 8,
          top: active.rect.top >= 80 ? active.rect.top - 8 : active.rect.bottom + 8,
          // Centre over the block, keeping both edges at least 8px inside the viewport.
          transform: `translate(clamp(0px, ${active.rect.left + center * active.rect.width - 8}px - 50%, 100vw - 16px - 100%), ${active.rect.top >= 80 ? '-100%' : '0'})`,
        }}>
        <span className="flex items-center gap-1"><Zap size={15} className="text-accent" />{power}</span>
        <span className="flex items-center gap-1"><Gauge size={15} className="text-accent" />{cadence}</span>
        <span className="flex items-center gap-1"><Clock3 size={15} className="text-accent" />{targets.duration}</span>
      </div>, document.body)}
  </>
}

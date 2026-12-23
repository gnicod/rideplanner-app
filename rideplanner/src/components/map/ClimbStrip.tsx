import { useEffect, useRef } from 'react'
import { Mountain, Plane, X, ZoomIn } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { DetectedClimb, SectionStats } from '../../hooks/use-elevation-chart'
import type { ClimbName } from '../../lib/cols'
import { gradientColor } from '../../utils/geo'
import { KmStrip } from '../ui/KmStrip'
import { ClimbDescent } from './ClimbDescent'
import { ClimbSideLine } from './ClimbSideLine'

export interface StripFigure {
  key: string
  label: string
  value: string
  unit: string
}

interface Props {
  stats: SectionStats
  figures: StripFigure[]
  /** "Col du Galibier (2642 m)", "Col de la Forclaz 1147 m · km 12.4", "Climb 2"; null for a free selection */
  title: string | null
  /**
   * After a via col's name in the title: "1147 m · km 12.4". It never truncates (the name
   * does), so the col's height and km stay readable at 360 px
   */
  titleDetail?: string | null
  /** The col the title names (its sheet opens from the title) */
  colId: string | null
  /** The top col's name, for the side line (never for a "via" col: it implies no side) */
  sideName: ClimbName | undefined
  /**
   * The climb's "climb est. 42m · Tempo · hoods · 3.5 W/kg" (lib/ride-time at the rider's preset)
   * as chunks ("climb est. 42m", "Tempo · hoods", "3.5 W/kg"), and its tooltip with the
   * weight. One line under the side line on phones, under the km strip on the desktop band.
   * Null for a free selection
   */
  est?: { chunks: string[]; title: string } | null
  /** The max line ("Max 9.1% (500 m) at km 5.1") and its swatch; null on short climbs */
  maxLabel: string | null
  max500: number | null
  /** A short plot (the phone sheet at half, a low desktop card): smaller type, the max line and the km strip share a row */
  compact: boolean
  climb: DetectedClimb | null
  climbs: DetectedClimb[]
  phone: boolean
  onOpenCol: (colId: string) => void
  onZoom: () => void
  /**
   * Fly the strip's part: "Fly this climb" (climbs of 500 m or more; desktop only, phones
   * have it behind the Climbs row ⋯) or the "Fly this stretch" pill (a selection of 500 m or
   * more, both sizes). Null hides it
   */
  onFly?: (() => void) | null
  onClose: () => void
  /** The strip's outer height in px (margin included), 0 once it closes */
  onHeight?: (px: number) => void
}

/**
 * The selected climb (or stretch) as a strip above the profile, never over it: the title and
 * side line with Zoom and Close, the four figures on one line (labels and values never wrap),
 * the steepest 500 m and the per-km strip, then the descent disclosure
 */
export function ClimbStrip(p: Props) {
  const { t } = useTranslation()
  const { compact, onHeight } = p
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || !onHeight) return
    const report = () => onHeight(Math.ceil(el.getBoundingClientRect().height + parseFloat(getComputedStyle(el).marginTop || '0')))
    const observer = new ResizeObserver(report)
    observer.observe(el)
    report()
    return () => {
      observer.disconnect()
      onHeight(0)
    }
  }, [onHeight])

  // 44 px on touch. On the title row they start at the top padding and hang down over the
  // figures row (negative margins, never past the strip: its overflow would clip the hit area),
  // so the row stays as tall as the title
  const buttons = (
    <div className={`shrink-0 flex items-center -mr-1.5 ${p.title ? 'self-start -mt-1.5 -mb-3.5 pointer-coarse:-mb-6' : '-my-1'}`}>
      {p.onFly && p.title && !p.phone && (
        // Labelled on the wide desktop band, the icon on a low card (the title keeps its room)
        <button
          type="button"
          data-testid="fly-climb"
          onClick={(e) => { e.stopPropagation(); p.onFly?.() }}
          title={t('flyover.flyClimbTitle')}
          aria-label={t('flyover.flyClimb')}
          className={`h-8 min-w-8 pointer-coarse:h-11 pointer-coarse:min-w-11 flex items-center justify-center gap-1.5 rounded-md text-text-muted hover:text-accent transition-colors ${!compact ? 'px-2 text-[12px] font-semibold' : ''}`}
        >
          <Plane size={15} aria-hidden="true" />
          {!compact && <span className="whitespace-nowrap">{t('flyover.flyClimb')}</span>}
        </button>
      )}
      {p.onFly && !p.title && (
        <button
          type="button"
          data-testid="fly-stretch"
          onClick={(e) => { e.stopPropagation(); p.onFly?.() }}
          title={t('flyover.flyStretchTitle')}
          className="h-8 pointer-coarse:h-11 px-2.5 mr-1 flex items-center gap-1.5 rounded-full border border-border text-[12px] font-semibold text-text-main hover:border-accent/50 hover:text-accent transition-colors whitespace-nowrap"
        >
          <Plane size={14} aria-hidden="true" /> {t('flyover.flyStretch')}
        </button>
      )}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); p.onZoom() }}
        title={t('elevation.zoomToSelection')}
        aria-label={t('elevation.zoomToSelection')}
        className="w-8 h-8 pointer-coarse:w-11 pointer-coarse:h-11 flex items-center justify-center rounded-md text-text-muted hover:text-accent transition-colors"
      >
        <ZoomIn size={15} />
      </button>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); p.onClose() }}
        title={t('elevation.close')}
        aria-label={t('elevation.close')}
        className="w-8 h-8 pointer-coarse:w-11 pointer-coarse:h-11 flex items-center justify-center rounded-md text-text-muted hover:text-text-main transition-colors"
      >
        <X size={15} />
      </button>
    </div>
  )

  const titleText = p.title && (
    <>
      <Mountain size={compact ? 12 : 14} className="shrink-0 text-text-muted" aria-hidden="true" />
      {p.titleDetail ? (
        // A via col: it breaks between the name and "1147 m · km 18.3" on a narrow phone
        // (two lines at most), never inside the figures, never cutting them off
        <span className="min-w-0 line-clamp-2">
          {p.title}{' '}
          <span data-testid="profile-climb-detail" className="whitespace-nowrap font-medium tabular-nums">{p.titleDetail}</span>
        </span>
      ) : <span className="truncate">{p.title}</span>}
    </>
  )
  const titleClass = `relative self-start max-w-full flex items-center gap-1.5 font-semibold text-text-main text-left leading-tight ${compact ? 'text-[12px]' : 'text-[13px]'}`

  const figures = (
    <div className={`min-w-0 flex-1 flex items-stretch overflow-hidden whitespace-nowrap ${compact ? 'gap-x-2' : 'gap-x-2.5'}`}>
      {p.figures.map((stat, i) => (
        <div key={stat.key} data-testid="strip-figure" data-figure={stat.key} className={`shrink-0 flex items-stretch ${compact ? 'gap-2' : 'gap-2.5'}`}>
          {i > 0 && <div className="w-px bg-border self-stretch" />}
          <div className={`flex flex-col justify-center ${compact ? 'gap-0.5' : 'gap-1'}`} title={stat.label}>
            <div data-testid="strip-figure-label" className={`leading-none font-medium text-text-muted whitespace-nowrap ${compact ? 'text-[10px]' : 'text-[11px]'}`}>{stat.label}</div>
            <div data-testid="strip-figure-value" className={`font-display font-bold leading-none tabular-nums whitespace-nowrap text-text-main ${compact ? 'text-[14px]' : 'text-[17px]'}`}>
              {stat.value}<span className={`${compact ? 'text-[10px]' : 'text-[11px]'} font-medium text-text-muted ml-0.5`}>{stat.unit}</span>
            </div>
          </div>
        </div>
      ))}
    </div>
  )

  const maxLine = p.maxLabel !== null && (
    <div className={`min-w-0 flex items-center gap-1.5 font-medium text-text-main whitespace-nowrap ${compact ? 'shrink-0 max-w-[60%] text-[10.5px]' : 'text-[11.5px]'}`}>
      {p.max500 !== null && <span className={`rounded-sm shrink-0 ${compact ? 'w-2 h-2' : 'w-2.5 h-2.5'}`} style={{ background: gradientColor(p.max500) }} />}
      <span data-testid="climb-max-500" className="truncate" title={t('elevation.gradeCaveat')}>{p.maxLabel}</span>
    </div>
  )

  // The col's name opens its sheet (its sides, their figures). The hit area grows on touch
  // without making the strip taller
  const titleEl = p.title && (p.colId ? (
    <button
      type="button"
      data-testid="profile-climb-name"
      onClick={(e) => { e.stopPropagation(); p.onOpenCol(p.colId!) }}
      title={t('cols.openColSheet', { name: p.title })}
      className={`${titleClass} hover:text-accent transition-colors pointer-coarse:after:content-[''] pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2`}
    >
      {titleText}
    </button>
  ) : (
    <span data-testid="profile-climb-name" className={titleClass}>{titleText}</span>
  ))
  // "est.": a model's time, its preset named on the line, W/kg and kg in the tooltip
  const estLine = (cls: string) => p.est && (
    // Never truncated: the time and its basis (preset, W/kg) are one claim. A narrow strip
    // breaks between the chunks, never inside one
    <span data-testid="climb-est" title={p.est.title} className={`block min-w-0 tabular-nums ${cls}`}>
      {p.est.chunks.map((c, i) => (
        <span key={i} className="whitespace-nowrap">{i > 0 ? ' · ' : ''}{c}</span>
      ))}
      <span className="sr-only">{` (${p.est.title})`}</span>
    </span>
  )

  const descent = p.climb && <ClimbDescent key={p.climb.peakIdx} climb={p.climb} climbs={p.climbs} phone={p.phone} oneLine={!p.phone} />
  const rootClass = 'shrink-0 mx-2 mt-1.5 flex flex-col min-w-0 overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-width:thin] bg-bg-card border border-course/40'

  // Desktop: one band, as low as it can be (the dock grows by it, the map gives way). Title
  // and side line on one row over the figures on the left, the max line over the km strip
  // on the right, Zoom and Close at the end; the descent folds into one line under it
  if (!p.phone && !compact) {
    return (
      <div ref={ref} data-testid="profile-stats-card" data-layout="wide" className={`${rootClass} rounded-xl px-3 py-1.5 gap-0.5 max-h-[60%]`}>
        <div className="flex items-center gap-4 min-w-0">
          <div className="min-w-0 flex-1 flex flex-col gap-1">
            {p.title && (
              <div className="flex items-baseline gap-2 min-w-0">
                <div className="min-w-0 shrink-0 max-w-[65%] flex">{titleEl}</div>
                <ClimbSideLine name={p.sideName} className="text-text-muted text-[12px]" />
              </div>
            )}
            {figures}
          </div>
          <div className="w-[40%] max-w-[460px] min-w-[180px] shrink-0 flex flex-col gap-1">
            {maxLine}
            <KmStrip blocks={p.stats.kmBlocks} />
            {estLine('text-text-muted text-[11.5px] leading-tight')}
          </div>
          <div className="shrink-0 self-center [&>div]:my-0">{buttons}</div>
        </div>
        {descent}
      </div>
    )
  }

  return (
    <div
      ref={ref}
      data-testid="profile-stats-card"
      data-compact={compact || undefined}
      className={`${rootClass} ${compact ? 'rounded-lg px-2.5 py-1.5 gap-1 max-h-[70%]' : 'rounded-xl px-3 py-2 gap-1.5 max-h-[60%]'}`}
    >
      {p.title ? (
        <div className="flex items-center gap-1 min-w-0">
          <div className="min-w-0 flex-1 flex flex-col gap-0.5">
            {titleEl}
            <ClimbSideLine name={p.sideName} className={`text-text-muted ${compact ? 'text-[10.5px]' : 'text-[12px]'}`} />
            {estLine(`text-text-muted ${compact ? 'text-[10.5px]' : 'text-[12px]'}`)}
          </div>
          {buttons}
        </div>
      ) : null}
      <div className="flex items-center gap-1 min-w-0">
        {figures}
        {!p.title && buttons}
      </div>
      {compact ? (
        <div className="flex items-center gap-2 min-w-0">
          {maxLine}
          <div className="flex-1 min-w-0"><KmStrip blocks={p.stats.kmBlocks} compact /></div>
        </div>
      ) : (
        <>
          {maxLine}
          <KmStrip blocks={p.stats.kmBlocks} />
        </>
      )}
      {descent}
    </div>
  )
}

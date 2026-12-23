import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, ChevronRight, MessageSquarePlus } from 'lucide-react'
import type { DetectedClimb, KmBlock } from '../../lib/climbs'
import { descentBlocks, lastDescent, signedGrade } from '../../lib/descents'
import { interpolatePoint } from '../../lib/stages'
import { useDescents } from '../../hooks/use-descents'
import { useSheetPeek } from '../../hooks/use-sheet-peek'
import { fitMapBounds } from '../../hooks/use-elevation-chart'
import { useRouteStore } from '../../store/route-store'
import { useDescentHighlight } from '../../store/descent-highlight-store'
import { DescentStrip } from './DescentStrip'

interface Props {
  climb: DetectedClimb
  /** The climbs the card numbers (so "the descent after" matches the profile's climbs) */
  climbs: DetectedClimb[]
  /** Phone sheet: 1 km blocks, and picking a block drops the sheet to peek */
  phone: boolean
  /** Closed, on one line: the summary and the "Last descent" tag side by side (the desktop strip) */
  oneLine?: boolean
}

/**
 * "Descent 14 km · −6.1% · max −11% (500 m)" under a climb on the climb card: a disclosure, closed
 * by default. The max is the steepest 500 m (never a 100 m spike), left out on descents too
 * short for one. The route's final descent says so, with the km to go at its top.
 * Open, the slate strip per block (500 m in Full data, 1 km in Summary and on phones), the
 * steepest 500 m outlined and captioned, a tap on a block shows it on the map, and "Add note
 * here" opens the note form at the block's top. Figures only: no speeds, no ratings
 */
export function ClimbDescent({ climb, climbs, phone, oneLine = false }: Props) {
  const { t } = useTranslation()
  const elevationData = useRouteStore((s) => s.elevationData)
  const full = useRouteStore((s) => s.dataDensity === 'full')
  const openNoteEditor = useRouteStore((s) => s.openNoteEditor)
  const setHighlight = useDescentHighlight((s) => s.setHighlight)
  const peek = useSheetPeek()
  const { density, gapM, descents, afterClimb } = useDescents(climbs)
  const descent = afterClimb.get(climb.peakIdx) ?? null
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<KmBlock | null>(null)
  const blockM = full && !phone ? 500 : 1000
  const blocks = useMemo(
    () => (descent && open ? descentBlocks(elevationData, descent, blockM) : []),
    [descent, open, elevationData, blockM],
  )

  // The map outline belongs to this card: gone when it closes or the climb changes
  useEffect(() => () => setHighlight(null), [setHighlight])

  if (density !== 'ok') {
    // A climb card on a coarse file: say why there is no descent, once, muted
    if (density === 'none') return null
    return (
      <p data-testid="descent-sparse" title={t('descent.sparseHint', { m: gapM })} className="mt-1.5 text-[11px] leading-tight text-text-muted">
        {t('descent.sparse')}
      </p>
    )
  }
  if (!descent) return null

  const total = elevationData[elevationData.length - 1]?.distance ?? 0
  const km = (descent.lengthM / 1000).toFixed(1)
  const grade = signedGrade(descent.avgGrad, 1)
  const steepest = descent.steepest
  const summary = steepest
    ? t('descent.summaryMax', { km, grade, max: signedGrade(steepest.grad, 0) })
    : t('descent.summary', { km, grade })
  const isLast = lastDescent(descents, total) === descent
  const steepestText = steepest
    ? t('descent.steepest', { grade: signedGrade(steepest.grad, 1), toGo: ((total - steepest.start * 1000) / 1000).toFixed(1) })
    : t('descent.steepestNone')

  const toggle = () => {
    if (open) {
      setPicked(null)
      setHighlight(null)
    }
    setOpen(!open)
  }

  const pick = (b: KmBlock) => {
    const startM = b.start * 1000
    const endM = b.end * 1000
    setPicked(b)
    setHighlight({
      startM,
      endM,
      label: t('descent.mapLabel', { grade: signedGrade(b.grad), from: b.start.toFixed(1), to: b.end.toFixed(1) }),
    })
    const coords = [interpolatePoint(elevationData, startM), ...elevationData.filter((p) => p.distance > startM && p.distance < endM), interpolatePoint(elevationData, endM)]
      .map((p) => [p.lng, p.lat] as [number, number])
    // Phones: the sheet goes down to peek first, so the stretch is framed in the map it leaves
    peek?.()
    requestAnimationFrame(() => fitMapBounds(coords, 120))
  }

  const addNote = () => {
    if (!picked) return
    const p = interpolatePoint(elevationData, picked.start * 1000)
    openNoteEditor({ lat: p.lat, lng: p.lng })
  }

  return (
    <div data-testid="climb-descent" className={`border-t border-border w-0 min-w-full ${oneLine ? 'mt-0.5 pt-0.5' : 'mt-1.5 pt-1.5'}`}>
      <button
        type="button"
        data-testid="descent-toggle"
        aria-expanded={open}
        onClick={toggle}
        className={`w-full ${oneLine ? 'min-h-7' : 'min-h-8'} pointer-coarse:min-h-11 flex items-center gap-1 py-0.5 text-left text-[12px] font-semibold text-text-main hover:text-text-main/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-main/40 rounded-md`}
      >
        {open ? <ChevronDown size={14} className="shrink-0 text-text-muted" aria-hidden="true" /> : <ChevronRight size={14} className="shrink-0 text-text-muted" aria-hidden="true" />}
        <span className={`min-w-0 flex ${oneLine ? 'flex-row items-center gap-2.5' : 'flex-col gap-0.5'}`}>
          <span data-testid="descent-summary" className="truncate tabular-nums" title={steepest ? t('elevation.gradeCaveat') : undefined}>{summary}</span>
          {/* The finale: a neutral outlined tag (no new hue), then where it starts */}
          {isLast && (
            <span data-testid="descent-last" className="flex items-center gap-1.5 min-w-0 shrink-0 text-[11px] font-medium text-text-muted tabular-nums">
              <span className="shrink-0 px-1.5 rounded-[4px] border border-text-main text-text-main font-semibold leading-[16px]">{t('descent.lastTag')}</span>
              <span className="truncate">{t('descent.lastToGo', { km: descent.toGoKm.toFixed(1) })}</span>
            </span>
          )}
        </span>
      </button>
      {open && (
        <div className="flex flex-col gap-1 pt-0.5">
          <DescentStrip
            blocks={blocks}
            steepest={steepest ? { start: steepest.start, end: steepest.end } : null}
            picked={picked?.start ?? null}
            onPick={pick}
          />
          <span data-testid="descent-steepest" className="text-[11px] font-medium leading-tight text-text-muted tabular-nums">
            {steepestText}
          </span>
          {picked ? (
            <button
              type="button"
              data-testid="descent-add-note"
              onClick={addNote}
              className="self-start min-h-8 pointer-coarse:min-h-11 inline-flex items-center gap-1.5 px-2 rounded-control border border-border text-[11.5px] font-semibold text-text-main hover:border-text-main/50 transition-colors"
            >
              <MessageSquarePlus size={13} aria-hidden="true" />
              {t('descent.addNote')}
              <span className="font-normal text-text-muted tabular-nums">km {picked.start.toFixed(1)}</span>
            </button>
          ) : (
            <span className="text-[10.5px] leading-tight text-text-muted">{t('descent.tapHint')}</span>
          )}
        </div>
      )}
    </div>
  )
}

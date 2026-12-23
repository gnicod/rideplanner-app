import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { blockLabelFits, descentBlocks, descentsFor, lastDescent, signedGrade, type Descent } from '../../lib/descents'
import type { ElevationSample } from '../../lib/climbs'
import { DESCENT, PRINT, descentStep } from '../../config/palette'

/** SVG units: about 1 px at the half-page column width, so 6.5 units of text print at ~5 pt */
const W = 360
const STRIP_Y = 1
const STRIP_H = 12
const TICK_Y = STRIP_Y + STRIP_H
/** The blocks' figures: a block too narrow for its figure prints none (never a cut "−3") */
const BLOCK_FONT = 6.5
/** Long descents print 2 km blocks: 1 km blocks would be too narrow for their figures */
const LONG_DESCENT_M = 20_000
/** Km-to-go ticks every this many km, between the top's and the bottom's */
const TICK_EVERY_KM = 5
/**
 * The end labels sit this far inside the strip: anchored exactly on its edge, a font whose
 * glyphs overhang their advance (another system font, print hinting) cut the last digit
 */
const END_LABEL_INSET = 1.5

interface Props {
  descent: Descent
  data: readonly ElevationSample[]
  colSpan: number
}

/**
 * One row under a climb in the roadbook's climb table: "Descent 28.6 km · −5.3% · max −13.0%
 * (500 m)" (no max on a descent too short for one), then the strip as ink tints (lighter to darker as it drops, so it survives
 * greyscale and a photocopier) with signed figures, the steepest 500 m outlined, and km-to-go
 * ticks under it. The sheet's final descent (bottom within 20 km of the finish) leads with a
 * boxed "Last descent"; the strip's first tick gives the km to go at its top
 */
export function RoadbookDescentRow({ descent, data, colSpan }: Props) {
  const { t } = useTranslation()
  const blockM = descent.lengthM > LONG_DESCENT_M ? 2000 : 1000
  const blocks = useMemo(() => descentBlocks(data, descent, blockM), [data, descent, blockM])
  const total = data[data.length - 1]?.distance ?? 0
  const from = descent.startDist
  const span = Math.max(1, descent.endDist - from)
  const x = (m: number) => ((m - from) / span) * W
  const toGoLabel = t('descent.roadbookToGo')

  // Ticks: the top ("38.1 km to go"), each whole TICK_EVERY_KM of km to go, the bottom; inner
  // ones keep clear of the ends
  const ticks = useMemo(() => {
    const toGo = (m: number) => (total - m) / 1000
    const out: { m: number; label: string }[] = [{ m: descent.startDist, label: `${toGo(descent.startDist).toFixed(1)} ${toGoLabel}` }]
    const first = Math.floor(toGo(descent.startDist) / TICK_EVERY_KM) * TICK_EVERY_KM
    for (let k = first; k > toGo(descent.endDist); k -= TICK_EVERY_KM) {
      const m = total - k * 1000
      if (m - descent.startDist < span * 0.15 || descent.endDist - m < span * 0.08) continue
      out.push({ m, label: String(k) })
    }
    out.push({ m: descent.endDist, label: toGo(descent.endDist).toFixed(1) })
    return out
  }, [descent, total, span, toGoLabel])

  const steepest = descent.steepest
  // The same cached list the climb table matched this descent from, so identity holds
  const isLast = lastDescent(descentsFor(data), total) === descent
  const numbers = blocks.length <= 24
  return (
    <tr data-testid="roadbook-descent">
      <td colSpan={colSpan} className="pt-[1px] pb-[2px] pl-3 border-b border-ink/35">
        <div data-testid="roadbook-descent-line" className="text-[7pt] leading-tight">
          <span aria-hidden="true">↳ </span>
          {isLast && (
            // The km to go at its top is the strip's first tick, right under the tag: not twice
            <span data-testid="roadbook-descent-last" title={t('descent.lastToGo', { km: descent.toGoKm.toFixed(1) })}>
              <span className="px-[2px] border border-ink font-bold">{t('descent.lastTag')}</span>
              {' '}
            </span>
          )}
          {steepest
            ? t('descent.roadbookRow', { km: (descent.lengthM / 1000).toFixed(1), grade: signedGrade(descent.avgGrad, 1), steepest: signedGrade(steepest.grad, 1) })
            : t('descent.summary', { km: (descent.lengthM / 1000).toFixed(1), grade: signedGrade(descent.avgGrad, 1) })}
        </div>
        <svg
          data-testid="roadbook-descent-strip"
          data-blocks={blocks.length}
          viewBox={`0 0 ${W} 22`}
          className="block w-full h-auto"
          role="img"
          aria-label={t('descent.strip')}
        >
          {blocks.map((b) => {
            const step = descentStep(b.grad)
            const x0 = x(b.start * 1000)
            const w = x(b.end * 1000) - x0
            const dark = step >= 3
            const label = signedGrade(b.grad)
            return (
              <g key={b.start}>
                <rect
                  x={x0}
                  y={STRIP_Y}
                  width={w}
                  height={STRIP_H}
                  fill={step < 0 ? PRINT.paper : PRINT.ink}
                  fillOpacity={step < 0 ? 1 : DESCENT.printAlpha[step]}
                  stroke={PRINT.ink}
                  strokeWidth={0.4}
                />
                {numbers && blockLabelFits(label, w, BLOCK_FONT) && (
                  <text
                    x={x0 + w / 2}
                    y={STRIP_Y + STRIP_H / 2 + 2.3}
                    textAnchor="middle"
                    fontSize={BLOCK_FONT}
                    fontWeight={700}
                    fill={dark ? PRINT.paper : PRINT.ink}
                  >
                    {label}
                  </text>
                )}
              </g>
            )
          })}
          {steepest && (
            <rect
              data-testid="roadbook-descent-steepest"
              x={x(steepest.start * 1000)}
              y={STRIP_Y - 0.5}
              width={Math.max(2, x(steepest.end * 1000) - x(steepest.start * 1000))}
              height={STRIP_H + 1}
              fill="none"
              stroke={PRINT.ink}
              strokeWidth={1.8}
            />
          )}
          {ticks.map((tk, i) => {
            const tx = x(tk.m)
            const anchor = i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle'
            const lx = anchor === 'start' ? tx + END_LABEL_INSET : anchor === 'end' ? tx - END_LABEL_INSET : tx
            return (
              <g key={`${tk.m}-${i}`}>
                <line x1={tx} x2={tx} y1={TICK_Y} y2={TICK_Y + 2.5} stroke={PRINT.ink} strokeWidth={0.6} />
                <text x={lx} y={TICK_Y + 8} textAnchor={anchor} fontSize={5.5} fill={PRINT.ink}>{tk.label}</text>
              </g>
            )
          })}
        </svg>
      </td>
    </tr>
  )
}

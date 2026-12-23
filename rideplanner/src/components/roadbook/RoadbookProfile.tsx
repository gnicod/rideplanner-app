import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { ElevationPoint, POI, SurfaceSegment } from '../../types'
import type { RefillGap } from '../../lib/refill-gaps'
import { downsampleProfile, elevationAxis, type NumberedClimb } from '../../lib/roadbook'
import { PRINT, SURFACE_COLORS, SURFACE_PATTERNS } from '../../config/palette'

interface RoadbookProfileProps {
  elevationData: ElevationPoint[]
  climbs: NumberedClimb[]
  notes: POI[]
  gaps: RefillGap[]
  kmStep: number
  /** Surface stretches in the same km as the profile; null = no band */
  surface?: SurfaceSegment[] | null
}

// SVG user units. The sheet scales it to the page width, so it stays vector on paper
const W = 1000
const H = 190
const PAD = { left: 40, right: 8, top: 22, bottom: 18 }
const PLOT_W = W - PAD.left - PAD.right
const PLOT_H = H - PAD.top - PAD.bottom
/** Surface band under the axis line, pushing the km labels down */
const BAND_H = 7
const BAND_GAP = 2

/**
 * Printable elevation profile: a grey area, climbs hatched and labelled C1, C2…,
 * refill gaps as a dotted band, notes as N1, N2… on a top strip, and the road surface
 * as a band under the axis. Black and white friendly: patterns, labels and fills that
 * differ in lightness, never hue alone. Drawn from the store's profile,
 * independent of the interactive chart
 */
export function RoadbookProfile({ elevationData, climbs, notes, gaps, kmStep, surface }: RoadbookProfileProps) {
  const { t } = useTranslation()
  const total = elevationData.length ? elevationData[elevationData.length - 1].distance : 0

  const { area, line, axis, x, y } = useMemo(() => {
    const samples = downsampleProfile(elevationData)
    const ax = elevationAxis(samples)
    const sx = (d: number) => PAD.left + (total > 0 ? (d / total) * PLOT_W : 0)
    const sy = (e: number) => PAD.top + PLOT_H - ((e - ax.min) / (ax.max - ax.min)) * PLOT_H
    const pts = samples.map((p) => `${sx(p.distance).toFixed(1)},${sy(p.elevation).toFixed(1)}`)
    const base = (PAD.top + PLOT_H).toFixed(1)
    return {
      line: `M${pts.join('L')}`,
      area: `M${sx(0).toFixed(1)},${base}L${pts.join('L')}L${sx(total).toFixed(1)},${base}Z`,
      axis: ax,
      x: sx,
      y: sy,
    }
  }, [elevationData, total])

  if (total <= 0) return null

  const bottom = PAD.top + PLOT_H
  const band = surface && surface.length > 0 ? surface : null
  // Everything below the axis line moves down by the band's height
  const shift = band ? BAND_H + BAND_GAP * 2 : 0
  const { fill } = SURFACE_COLORS.light
  const kmTicks: number[] = []
  for (let km = 0; km * 1000 <= total; km += kmStep) kmTicks.push(km)
  const elevTicks = [axis.min, Math.round((axis.min + axis.max) / 2 / 50) * 50, axis.max]

  return (
    <svg data-testid="roadbook-profile" viewBox={`0 0 ${W} ${H + shift}`} className="w-full h-auto block font-display" role="img" aria-label={t('roadbook.profile')}>
      <defs>
        <pattern id="rb-hatch" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" stroke={PRINT.ink} strokeWidth="1.8" />
        </pattern>
        <pattern id="rb-dots" patternUnits="userSpaceOnUse" width="5" height="5">
          <circle cx="2.5" cy="2.5" r="1" fill={PRINT.ink} />
        </pattern>
        <pattern id="rb-sf-dots" patternUnits="userSpaceOnUse" width="3.5" height="3.5">
          <circle cx="1.75" cy="1.75" r="0.7" fill={PRINT.ink} />
        </pattern>
        <pattern id="rb-sf-checker" patternUnits="userSpaceOnUse" width="5" height="5">
          <rect x="0" y="0" width="2.5" height="2.5" fill={PRINT.ink} opacity="0.6" />
          <rect x="2.5" y="2.5" width="2.5" height="2.5" fill={PRINT.ink} opacity="0.6" />
        </pattern>
        <pattern id="rb-sf-hatch" patternUnits="userSpaceOnUse" width="4" height="4" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="4" stroke={PRINT.ink} strokeWidth="0.6" opacity="0.6" />
        </pattern>
        <clipPath id="rb-area">
          <path d={area} />
        </clipPath>
      </defs>

      {/* Grid and axes */}
      {elevTicks.map((e) => (
        <g key={`e${e}`}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(e)} y2={y(e)} stroke={PRINT.rule} strokeWidth="0.6" strokeDasharray="3 3" />
          <text x={PAD.left - 4} y={y(e) + 3} textAnchor="end" fontSize="10" fill={PRINT.ink}>{e} m</text>
        </g>
      ))}
      {kmTicks.map((km) => (
        <g key={`k${km}`}>
          <line x1={x(km * 1000)} x2={x(km * 1000)} y1={bottom + shift} y2={bottom + shift + 3} stroke={PRINT.ink} strokeWidth="0.8" />
          <text x={x(km * 1000)} y={bottom + shift + 13} textAnchor="middle" fontSize="10" fill={PRINT.ink}>{km}</text>
        </g>
      ))}

      {/* Profile */}
      <path d={area} fill={PRINT.area} />
      <g clipPath="url(#rb-area)">
        {climbs.map((c) => (
          <rect key={c.number} x={x(c.startDist)} y={PAD.top} width={Math.max(1, x(c.endDist) - x(c.startDist))} height={PLOT_H} fill="url(#rb-hatch)" opacity="0.55" />
        ))}
      </g>
      <path d={line} fill="none" stroke={PRINT.ink} strokeWidth="1.4" strokeLinejoin="round" />
      <line x1={PAD.left} x2={W - PAD.right} y1={bottom} y2={bottom} stroke={PRINT.ink} strokeWidth="0.8" />

      {/* Refill gaps: a dotted band under the axis line, labelled */}
      {gaps.map((g) => (
        <g key={`g${g.startDist}`}>
          <rect x={x(g.startDist)} y={bottom - 7} width={Math.max(1, x(g.endDist) - x(g.startDist))} height="6" fill="url(#rb-dots)" stroke={PRINT.ink} strokeWidth="0.5" />
        </g>
      ))}

      {/* Road surface: fill by lightness, plus a pattern for loose gravel, cobbles, unknown */}
      {band && (
        <g data-testid="roadbook-surface-band">
          {band.map((s) => {
            const x0 = x(s.startDistance)
            const w = Math.max(0.5, x(s.endDistance) - x0)
            const pattern = SURFACE_PATTERNS[s.surface]
            return (
              <g key={s.startDistance} data-surface={s.surface}>
                <rect x={x0} y={bottom + BAND_GAP} width={w} height={BAND_H} fill={fill[s.surface]} />
                {pattern && <rect x={x0} y={bottom + BAND_GAP} width={w} height={BAND_H} fill={`url(#rb-sf-${pattern})`} />}
              </g>
            )
          })}
          <rect x={PAD.left} y={bottom + BAND_GAP} width={PLOT_W} height={BAND_H} fill="none" stroke={PRINT.ink} strokeWidth="0.5" />
        </g>
      )}

      {/* Climb labels at the top */}
      {climbs.map((c) => {
        const cx = (x(c.startDist) + x(c.endDist)) / 2
        const cy = Math.max(PAD.top + 8, y(c.peakElev) - 8)
        return (
          <g key={`l${c.number}`}>
            <rect x={cx - 11} y={cy - 8} width="22" height="12" rx="2" fill={PRINT.paper} stroke={PRINT.ink} strokeWidth="0.8" />
            <text x={cx} y={cy + 1.5} textAnchor="middle" fontSize="9.5" fontWeight="700" fill={PRINT.ink}>C{c.number}</text>
          </g>
        )
      })}

      {/* Notes: a numbered flag on the top strip and a dotted guide down to the profile */}
      {notes.map((n, i) => {
        const nx = x(n.distanceAlongRoute)
        return (
          <g key={n.id}>
            <line x1={nx} x2={nx} y1={PAD.top - 4} y2={bottom} stroke={PRINT.ink} strokeWidth="0.6" strokeDasharray="1.5 2" />
            <rect x={nx - 10} y={2} width="20" height="13" fill={PRINT.ink} />
            <text x={nx} y={12} textAnchor="middle" fontSize="9.5" fontWeight="700" fill={PRINT.paper}>N{i + 1}</text>
          </g>
        )
      })}
    </svg>
  )
}

import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { ElevationPoint, POI } from '../../types'
import { SNAPSHOT_HEIGHT, SNAPSHOT_WIDTH, useMapSnapshot } from '../../hooks/use-map-snapshot'
import { pointAtDistance, projectInFrame, simplifyInFrame, type NumberedClimb } from '../../lib/roadbook'
import { PRINT, COURSE } from '../../config/palette'
import { nearestOnBox, placeLabels, type Box, type LabelRequest, type PlacedLabel } from '../../lib/label-placement'

interface RoadbookMapProps {
  elevationData: ElevationPoint[]
  climbs: NumberedClimb[]
  notes: POI[]
  kmStep: number
}

/** Loops finish where they start: one "S/F" marker instead of two on top of each other */
const SAME_PLACE_PX = 14
/** Label sizes in frame px (bold condensed figures at 10 px) */
const LABEL_H = 11
const TAG_W = 22
const TAG_H = 14
const textWidth = (label: string) => label.length * 5.8 + 2
const box = ([x, y]: [number, number], w: number, h: number, owner?: string): Box & { owner?: string } => ({ x: x - w / 2, y: y - h / 2, w, h, owner })

/**
 * Static map for the printed sheet: a one-off MapLibre image of the base map and route,
 * with vector markers on top (start, finish, km, climb tops, notes). If the base map
 * can't render, the route trace is drawn in SVG so the sheet is still useful
 */
export function RoadbookMap({ elevationData, climbs, notes, kmStep }: RoadbookMapProps) {
  const { t } = useTranslation()
  const { frame, snapshot } = useMapSnapshot(elevationData)

  const overlay = useMemo(() => {
    if (elevationData.length < 2) return null
    const total = elevationData[elevationData.length - 1].distance
    const project = (p: { lat: number; lng: number }) => projectInFrame(frame, p)
    const start = project(elevationData[0])
    const finish = project(elevationData[elevationData.length - 1])
    const kms: Array<{ km: number; xy: [number, number] }> = []
    for (let km = kmStep; km * 1000 < total - kmStep * 250; km += kmStep) {
      const p = pointAtDistance(elevationData, km * 1000)
      if (p) kms.push({ km, xy: project(p) })
    }
    const tops = climbs.map((c) => ({ label: `C${c.number}`, xy: project(elevationData[c.peakIdx] ?? elevationData[0]) }))
    const noteMarks = notes.map((n, i) => ({ label: `N${i + 1}`, xy: project(n) }))
    const loop = Math.hypot(start[0] - finish[0], start[1] - finish[1]) < SAME_PLACE_PX

    // Climbs, then notes, then km numbers (dropped when there is no room): close points
    // push their labels apart, with a leader line back to the point
    const obstacles = [
      box(start, loop ? 26 : 18, 18),
      ...(loop ? [] : [box(finish, 18, 18)]),
      ...tops.map((c) => ({ x: c.xy[0] - 6, y: c.xy[1] - 9, w: 12, h: 10, owner: c.label })),
      ...kms.map((k) => box(k.xy, 7, 7, `km${k.km}`)),
    ]
    const requests: LabelRequest[] = [
      ...tops.map((c) => ({ id: c.label, anchor: c.xy, w: textWidth(c.label), h: LABEL_H, gap: 8, prefer: 'right' as const })),
      ...noteMarks.map((n) => ({ id: n.label, anchor: n.xy, w: TAG_W, h: TAG_H, gap: 6, prefer: 'center' as const })),
      ...kms.map((k) => ({ id: `km${k.km}`, anchor: k.xy, w: textWidth(String(k.km)), h: LABEL_H, gap: 4, prefer: 'above-right' as const, optional: true })),
    ]
    const labels = new Map(placeLabels(requests, obstacles, { w: SNAPSHOT_WIDTH, h: SNAPSHOT_HEIGHT }).map((l) => [l.id, l]))
    return {
      trace: simplifyInFrame(frame, elevationData),
      start,
      finish,
      loop,
      kms,
      tops,
      noteMarks,
      labels,
    }
  }, [elevationData, frame, climbs, notes, kmStep])

  return (
    <figure data-snapshot={snapshot.status} className="relative w-full aspect-[7/5] border border-ink overflow-hidden bg-paper m-0">
      {snapshot.status === 'ready' && (
        <img
          src={snapshot.dataUrl}
          alt=""
          data-testid="roadbook-map"
          className="absolute inset-0 w-full h-full"
        />
      )}
      {snapshot.status === 'loading' && (
        <span className="absolute inset-0 flex items-center justify-center text-[9pt] text-ink/70 print:hidden">{t('roadbook.mapLoading')}</span>
      )}
      {overlay && (
        <svg viewBox={`0 0 ${SNAPSHOT_WIDTH} ${SNAPSHOT_HEIGHT}`} className="absolute inset-0 w-full h-full font-display" aria-hidden="true">
          {snapshot.status !== 'ready' && (
            <>
              <polyline points={overlay.trace.map((p) => p.join(',')).join(' ')} fill="none" stroke={PRINT.ink} strokeWidth="9" strokeLinejoin="round" />
              <polyline points={overlay.trace.map((p) => p.join(',')).join(' ')} fill="none" stroke={COURSE.casing} strokeWidth="7" strokeLinejoin="round" />
              <polyline points={overlay.trace.map((p) => p.join(',')).join(' ')} fill="none" stroke={COURSE.line} strokeWidth="3.5" strokeLinejoin="round" />
            </>
          )}
          {/* Leader lines first, so every glyph and label sits on top of them */}
          {[...overlay.labels.values()].filter((l) => l.leader).map((l) => <Leader key={`leader-${l.id}`} label={l} />)}
          {overlay.kms.map(({ km, xy }) => {
            const l = overlay.labels.get(`km${km}`)
            return (
              <g key={`km${km}`}>
                <circle cx={xy[0]} cy={xy[1]} r="3" fill={PRINT.paper} stroke={PRINT.ink} strokeWidth="1.2" />
                {l && <text x={l.x} y={l.y + LABEL_H - 2} fontSize="10" fontWeight="700" fill={PRINT.ink} stroke={PRINT.paper} strokeWidth="3" paintOrder="stroke">{km}</text>}
              </g>
            )
          })}
          {overlay.tops.map(({ label, xy }) => {
            const l = overlay.labels.get(label)
            return (
              <g key={label}>
                <path d={`M${xy[0]},${xy[1] - 9} l6,10 h-12 z`} fill={PRINT.paper} stroke={PRINT.ink} strokeWidth="1.3" />
                {l && <text x={l.x} y={l.y + LABEL_H - 2} fontSize="10" fontWeight="700" fill={PRINT.ink} stroke={PRINT.paper} strokeWidth="3" paintOrder="stroke">{label}</text>}
              </g>
            )
          })}
          {overlay.noteMarks.map(({ label, xy }) => {
            const l = overlay.labels.get(label)
            if (!l) return null
            return (
              <g key={label}>
                {/* Moved off its point: a dot marks the exact place */}
                {l.leader && <circle cx={xy[0]} cy={xy[1]} r="2.6" fill={PRINT.ink} stroke={PRINT.paper} strokeWidth="1" />}
                <rect x={l.x} y={l.y} width={TAG_W} height={TAG_H} fill={PRINT.ink} stroke={PRINT.paper} strokeWidth="1" />
                <text x={l.x + TAG_W / 2} y={l.y + TAG_H / 2 + 3.5} textAnchor="middle" fontSize="9.5" fontWeight="700" fill={PRINT.paper}>{label}</text>
              </g>
            )
          })}
          <Marker xy={overlay.start} label={overlay.loop ? 'S/F' : 'S'} />
          {!overlay.loop && <Marker xy={overlay.finish} label="F" filled />}
        </svg>
      )}
      <figcaption className="absolute right-0 bottom-0 px-1 bg-paper/85 text-[6pt] text-ink/75 leading-tight">
        {snapshot.status === 'failed' ? t('roadbook.mapFallback') : t('roadbook.mapAttribution')}
      </figcaption>
    </figure>
  )
}

/** A thin ink line from a point to its label, haloed so it reads over the map */
function Leader({ label }: { label: PlacedLabel }) {
  const [x2, y2] = nearestOnBox(label, label.anchor)
  const [x1, y1] = label.anchor
  return (
    <g>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={PRINT.paper} strokeWidth="3" strokeLinecap="round" />
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={PRINT.ink} strokeWidth="1.2" strokeLinecap="round" />
    </g>
  )
}

function Marker({ xy, label, filled = false }: { xy: [number, number]; label: string; filled?: boolean }) {
  const w = label.length > 1 ? 26 : 18
  return (
    <g>
      <rect x={xy[0] - w / 2} y={xy[1] - 9} width={w} height="18" rx="9" fill={filled ? PRINT.ink : PRINT.paper} stroke={PRINT.ink} strokeWidth="1.6" />
      <text x={xy[0]} y={xy[1] + 4} textAnchor="middle" fontSize="11" fontWeight="800" fill={filled ? PRINT.paper : PRINT.ink}>{label}</text>
    </g>
  )
}

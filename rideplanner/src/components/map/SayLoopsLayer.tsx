import { useMemo } from 'react'
import { Layer, Marker, Source } from 'react-map-gl/maplibre'
import { useTranslation } from 'react-i18next'
import { useSayTheRide } from '../../store/say-the-ride-store'
import { COURSE, SURFACE } from '../../config/palette'

/** Where each loop's number sits along its line: apart, so three loops from one start don't stack */
const LABEL_AT = [0.35, 0.5, 0.65]

/**
 * "Say the ride" results on the map: every loop as the backend routed it (its own geometry,
 * never re-routed). The picked card's loop is the course magenta over a white casing, the
 * others slate under it. Each loop's number is a button that picks its card
 */
export function SayLoopsLayer() {
  const { t } = useTranslation()
  const open = useSayTheRide((s) => s.open)
  const phase = useSayTheRide((s) => s.phase)
  const selected = useSayTheRide((s) => s.selected)
  const select = useSayTheRide((s) => s.select)
  const loops = open && phase.kind === 'done' ? phase.loops : null

  const data = useMemo(() => (loops
    ? {
        type: 'FeatureCollection' as const,
        features: loops.map((l, i) => ({
          type: 'Feature' as const,
          properties: { idx: i },
          geometry: { type: 'LineString' as const, coordinates: l.coordinates.map((c) => [c[0], c[1]]) },
        })),
      }
    : null), [loops])

  const labels = useMemo(() => (loops ?? []).map((l, i) => {
    const c = l.coordinates[Math.min(l.coordinates.length - 1, Math.floor(l.coordinates.length * LABEL_AT[i % LABEL_AT.length]))]
    return { lng: c[0], lat: c[1] }
  }), [loops])

  if (!data || !loops) return null
  const isSel = ['==', ['get', 'idx'], selected]
  const notSel = ['!=', ['get', 'idx'], selected]
  return (
    <>
      <Source id="say-loops" type="geojson" data={data}>
        <Layer
          id="say-loops-other"
          type="line"
          filter={notSel as never}
          layout={{ 'line-join': 'round', 'line-cap': 'round' }}
          paint={{ 'line-color': SURFACE.light.muted, 'line-width': 4, 'line-opacity': 0.8 }}
        />
        <Layer
          id="say-loops-casing"
          type="line"
          filter={isSel as never}
          layout={{ 'line-join': 'round', 'line-cap': 'round' }}
          paint={{ 'line-color': COURSE.casing, 'line-width': 9 }}
        />
        <Layer
          id="say-loops-picked"
          type="line"
          filter={isSel as never}
          layout={{ 'line-join': 'round', 'line-cap': 'round' }}
          paint={{ 'line-color': COURSE.line, 'line-width': 5 }}
        />
      </Source>
      {labels.map((p, i) => (
        <Marker key={i} longitude={p.lng} latitude={p.lat} anchor="center">
          <button
            type="button"
            data-testid="say-loop-pin"
            data-selected={i === selected ? 'true' : undefined}
            onClick={() => select(i)}
            aria-label={t('say.loopN', { n: i + 1 })}
            aria-pressed={i === selected}
            // 30 px disc, 44 px target: the ::after is placed from the padding box (inside the
            // 2 px border, 26 px), so 9 px out each way makes 44 (7 px made 40)
            className={`relative w-[30px] h-[30px] rounded-full border-2 border-white shadow-float font-display text-[14px] font-bold flex items-center justify-center after:absolute after:content-[''] after:-inset-[9px] ${i === selected ? 'bg-accent text-accent-foreground' : 'bg-bg-card text-text-main'}`}
          >
            {i + 1}
          </button>
        </Marker>
      ))}
    </>
  )
}

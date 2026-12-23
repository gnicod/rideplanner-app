import { ArrowRight, MountainSnow } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { highRoads, type HighRoad, type CompiledWorld } from '../../packages/terrae-worlds'
import { trackAt } from '@terrae/engine/routes'
import { hrefFor } from './use-hash-route'
import type { TourCourse } from './scenic-tours'

const structures: Record<HighRoad['bridge'], string[]> = {
  suspension: ['Suspension bridge', 'Pont suspendu', 'Puente colgante'],
  truss: ['Steel truss bridge', 'Pont métallique', 'Puente de celosía'],
  bow: ['Steel arch', 'Arche en acier', 'Arco de acero'],
  masonry: ['Stone viaduct', 'Viaduc en pierre', 'Viaducto de piedra'],
  trestle: ['Timber trestle', 'Viaduc en bois', 'Viaducto de madera'],
}

// A plan view preserves the actual turns and highlights the bridge on the
// same road. Keep this separate from the numbered stages of the tour.
export function HighRoadCard({ stage, world }: { stage: TourCourse; world: CompiledWorld }) {
  const { i18n } = useTranslation()
  const lang = i18n.language.startsWith('fr') ? 1 : i18n.language.startsWith('es') ? 2 : 0
  const road = highRoads[world.def.id]
  const track = world.roads.get('highroad')?.track
  if (!road || !track) return null
  const x0 = Math.min(...track.x),
    z0 = Math.min(...track.z)
  const width = Math.max(...track.x) - x0,
    height = Math.max(...track.z) - z0
  const scale = Math.min(146 / width, 92 / height)
  const point = ({ x, z }: { x: number; z: number }) => [
    82 + (x - x0 - width / 2) * scale,
    56 + (z - z0 - height / 2) * scale,
  ]
  const points = Array.from({ length: 161 }, (_, i) =>
    point(trackAt(track, (track.total * i) / 160))
      .map((n) => n.toFixed(1))
      .join(','),
  ).join(' ')
  const [x, y] = point(trackAt(track, road.span))
  const [sx, sy] = point(trackAt(track, 0))
  const [ex, ey] = point(trackAt(track, track.total))
  return (
    <a
      data-testid="high-road"
      href={hrefFor({ name: 'route', id: stage.id })}
      className="group m-3 grid grid-cols-[minmax(0,1fr)_26%] items-center gap-2 rounded-card border border-border bg-bg-sunken px-4 py-3 text-white hover:bg-bg-card focus-visible:outline-2 focus-visible:outline-accent sm:grid-cols-[minmax(0,1fr)_152px_auto]"
    >
      <span>
        <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-accent">
          <MountainSnow size={15} />
          {['Spectacular roads', 'Routes spectaculaires', 'Carreteras espectaculares'][lang]}
        </span>
        <strong className="mt-1 block text-lg leading-tight">{stage.name}</strong>
        <span className="mt-1 block text-sm tabular-nums">
          {stage.km.toFixed(1)} km · ↗ {stage.ascentM} m
        </span>
        <span className="mt-1 block text-xs text-text-muted">
          {structures[road.bridge][lang]} · km {(road.span / 1000).toFixed(1)}
        </span>
      </span>
      <svg viewBox="0 0 164 112" aria-hidden="true" className="w-full">
        <polyline
          stroke="#74e4c4"
          fill="none"
          strokeWidth="2.7"
          points={points}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx={sx} cy={sy} r="4" fill="white" />
        <circle cx={ex} cy={ey} r="4" fill="#102932" stroke="white" strokeWidth="2" />
        <circle cx={x} cy={y} r="6" fill="#ffb24c" stroke="#102932" strokeWidth="2" />
      </svg>
      <span className="col-span-2 flex min-h-11 items-center justify-center gap-2 rounded-full bg-accent px-5 font-bold text-accent-foreground sm:col-span-1">
        {['Ride', 'Rouler', 'Pedalear'][lang]} <ArrowRight size={17} />
      </span>
    </a>
  )
}

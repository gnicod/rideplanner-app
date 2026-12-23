import { useMemo, useState } from 'react'
import { ArrowRight, Bike, Check, Circle, LockKeyhole, Mountain } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { signatureMission } from '../lib/free-ride/signature-mission'
import { paintWorld, passportStorage, wearPaint } from '../lib/free-ride/passport'
import type { CompiledWorld, Monument } from '../../packages/terrae-worlds'
import type { Exploration } from '../lib/free-ride/world-exploration'
import type { TourCourse } from './scenic-tours'
import { hrefFor } from './use-hash-route'

const sights: Record<Monument, string[]> = {
  wall: ['Great Wall', 'Grande Muraille', 'Gran Muralla'],
  lake: ['Frozen lake', 'Lac gelé', 'Lago helado'],
  ferry: ['Fjord ferry', 'Ferry du fjord', 'Ferri del fiordo'],
  eruption: ['Lava field', 'Champ de lave', 'Campo de lava'],
  falls: ['Behind the falls', 'Derrière les chutes', 'Tras la cascada'],
  cenote: ['Underground cenote', 'Cénote souterrain', 'Cenote subterráneo'],
  citadel: ['Citadel', 'Citadelle', 'Ciudadela'],
  temple: ['Temple', 'Temple', 'Templo'],
  pagoda: ['Mountain shrine', 'Sanctuaire', 'Santuario'],
  terraces: ['Hillside terraces', 'Cultures en terrasses', 'Terrazas'],
  viaduct: ['Viaduct', 'Viaduc', 'Viaducto'],
  harbour: ['Lighthouse', 'Phare', 'Faro'],
  glacier: ['Ice towers', 'Tours de glace', 'Torres de hielo'],
  needle: ['Rock spires', 'Aiguilles rocheuses', 'Agujas de roca'],
  fort: ['Castle', 'Château', 'Castillo'],
  oasis: ['Oasis', 'Oasis', 'Oasis'],
}
const km = (m: number) => (m / 1000).toFixed(1) + ' km'

export function SignatureStage({
  world,
  stage,
  progress,
}: {
  world: CompiledWorld
  stage: TourCourse
  progress: Exploration
}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language.startsWith('fr') ? 1 : i18n.language.startsWith('es') ? 2 : 0
  const [error, setError] = useState(false)
  const [paint, setPaint] = useState(() => paintWorld(passportStorage()))
  const m = useMemo(() => signatureMission(world, progress), [world, progress])
  const wearing = paint === world.def.id
  const road = world.roads.get(m.climb.end.road)!.def
  const hideName =
    ['secret', 'hidden'].includes(road.id) && world.def.stops.some((s) => s.secret && !progress.visited.has(s.name))
  const mission = [
    [m.visit, sights[m.spec.monument][lang] + ' · ' + km(m.monument)],
    [m.summit, (hideName ? t('rideApp.secretStop') : road.name) + ' · ↗ ' + m.climb.gain + ' m'],
    [
      m.explore,
      Math.min(100, Math.floor((m.covered / m.distance) * 100)) +
        '% / 95% · ' +
        ['Route explored', 'Parcours exploré', 'Ruta explorada'][lang],
    ],
  ] as const
  const toggle = () => {
    const next = wearing ? null : world.def.id
    const ok = wearPaint(next, passportStorage())
    setError(!ok)
    if (ok) setPaint(next)
  }
  return (
    <section
      className="m-3 overflow-hidden rounded-xl border border-accent/30 bg-bg-sunken"
      data-testid="signature-ride"
    >
      <a
        className="grid items-center gap-3 p-4 hover:bg-accent-soft sm:grid-cols-[1fr_34%_auto]"
        href={hrefFor({ name: 'route', id: stage.id })}
      >
        <div>
          <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-accent">
            <Mountain size={15} />
            {['Signature ride', 'Parcours signature', 'Ruta emblemática'][lang]}
          </span>
          <h3 className="mt-1 text-xl font-bold">{stage.name}</h3>
          <span className="text-sm text-text-muted">
            {stage.km.toFixed(1)} km · ↗ {stage.ascentM} m
          </span>
        </div>
        <svg viewBox="0 0 310 60" aria-hidden="true" className="max-h-16 w-full text-accent">
          <polygon points={'0,59 ' + m.profile + ' 310,59'} fill="currentColor" opacity=".14" />
          <polyline stroke="currentColor" strokeWidth="2" fill="none" points={m.profile} />
          <path d={'M' + (310 * m.monument) / m.distance + ' 3v55'} stroke="currentColor" strokeDasharray="3 3" />
          <circle cx={(310 * m.monument) / m.distance} cy="6" r="4" fill="currentColor" />
        </svg>
        <span className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-accent px-4 font-bold text-accent-foreground">
          {['Ride', 'Rouler', 'Pedalear'][lang]} <ArrowRight size={17} />
        </span>
      </a>
      <details className="border-t border-border">
        <summary className="flex min-h-12 cursor-pointer list-none flex-wrap items-center gap-2 px-4 py-2 text-sm font-bold [&::-webkit-details-marker]:hidden">
          <Bike size={21} color={m.spec.paint} />
          {['Unlock the bike colours', 'Débloquer les couleurs du vélo', 'Desbloquear los colores de la bici'][lang]}
          <span className="ml-auto flex items-center gap-1.5 tabular-nums text-accent">
            {mission.filter(([ok]) => ok).length} / 3 {m.earned ? <Check size={16} /> : <LockKeyhole size={15} />}
          </span>
        </summary>
        <div className="space-y-2 px-4 pb-4 text-sm">
          {mission.map(([ok, label]) => (
            <p key={label} className={'flex items-center gap-2 ' + (ok ? 'text-accent' : 'text-text-muted')}>
              {ok ? <Check size={15} /> : <Circle size={12} />} {label}
            </p>
          ))}
          <p className="text-xs text-text-muted">
            {
              [
                'Visit the landmark, ride the climb and cover 95% of this route across your solo rides.',
                'Visitez le site, parcourez la montée et explorez 95 % du parcours en solo, en une ou plusieurs sorties.',
                'Visita el lugar, sube el puerto y explora el 95 % de la ruta en tus salidas en solitario.',
              ][lang]
            }
          </p>
          {m.earned && (
            <button
              type="button"
              onClick={toggle}
              aria-pressed={wearing}
              className="min-h-11 rounded-full border border-accent px-4 font-semibold text-accent"
            >
              {wearing
                ? ['Restore paint', 'Retirer les couleurs', 'Restaurar colores'][lang]
                : ['Equip bike colours', 'Appliquer les couleurs', 'Aplicar colores'][lang]}
            </button>
          )}
          {error && <p role="alert">{t('rideApp.kitError')}</p>}
        </div>
      </details>
    </section>
  )
}

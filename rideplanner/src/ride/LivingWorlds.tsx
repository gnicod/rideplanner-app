import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowUpRight, CalendarDays, Sparkles } from 'lucide-react'
import { featuredRegions, type LivingRegion, compiledWorld, OPEN_WORLDS, type CompiledWorld } from '../../packages/terrae-worlds'
import { LandmarkSeal } from '../components/world3d/LandmarkSeal'
import { encounter } from '../lib/free-ride/encounter'
import { regionProgress } from '../lib/free-ride/region-progress'
import { passport, passportStorage } from '../lib/free-ride/passport'
import { livingWeek } from '../lib/free-ride/living-week'
import { explorationKey, type Exploration } from '../lib/free-ride/world-exploration'
import { hrefFor } from './use-hash-route'
import { rememberWorld } from './world-selection'

type Labels = [string, string, string]
const shows: Record<LivingRegion, Labels> = {
  catalunya: ['Human towers', 'Tours humaines', 'Castells'],
  jura: ['Pasture parade', 'Fête des alpages', 'Fiesta de los pastos'],
  alps: ['Hang gliders', 'Deltaplanes', 'Alas delta'],
  ardennes: ['Vintage classic', 'Classique rétro', 'Clásica retro'],
  dales: ['Sheepdog trials', 'Chiens de berger', 'Perros pastores'],
  outback: ['Wild horses', 'Chevaux sauvages', 'Caballos salvajes'],
  canaries: ['Volcanic vents', 'Cheminées volcaniques', 'Chimeneas volcánicas'],
  provence: ['Lavender harvest', 'Récolte de lavande', 'Cosecha de lavanda'],
  japan: ['Cherry blossom', 'Cerisiers en fleurs', 'Cerezos en flor'],
  dolomites: ['Paragliders', 'Parapentes', 'Parapentes'],
  atlantic: ['Tall ships', 'Grands voiliers', 'Grandes veleros'],
  pyrenees: ['Transhumance', 'Transhumance', 'Trashumancia'],
  cappadocia: ['Balloon festival', 'Montgolfières', 'Festival de globos'],
  norway: ['Fjord cruise', 'Croisière au fjord', 'Crucero por el fiordo'],
  iceland: ['Geyser fields', 'Champ de geysers', 'Géiseres'],
  tuscany: ['Vintage motors', 'Voitures de collection', 'Coches clásicos'],
  rockies: ['Fishing bears', 'Ours pêcheurs', 'Osos pescadores'],
  utah: ['Dust devils', 'Tourbillons de sable', 'Remolinos de polvo'],
  asturias: ['Cider fair', 'Fête du cidre', 'Fiesta de la sidra'],
  china: ['Dragon dance', 'Danse du dragon', 'Danza del dragón'],
  mexico: ['Día de Muertos', 'Fête des morts', 'Día de Muertos'],
  peru: ['Festival of the Sun', 'Fête du Soleil', 'Fiesta del Sol'],
  bali: ['Kite festival', 'Cerfs-volants', 'Festival de cometas'],
  patagonia: ['Condor flight', 'Vol des condors', 'Vuelo de cóndores'],
  newzealand: ['Shearing season', 'Tonte des moutons', 'Esquila'],
  lapland: ['Husky sleds', 'Chiens de traîneau', 'Trineos de huskies'],
  jordan: ['Desert caravan', 'Caravane du désert', 'Caravana del desierto'],
  egypt: ['Balloons over the Nile', 'Ballons sur le Nil', 'Globos sobre el Nilo'],
  sweden: ['Midsummer', 'Solstice d’été', 'Solsticio de verano'],
  scotland: ['Steam railway', 'Train à vapeur', 'Tren de vapor'],
  vietnam: ['River markets', 'Marchés du fleuve', 'Mercados del río'],
  nepal: ['Yak caravans', 'Caravanes de yaks', 'Caravanas de yaks'],
  greece: ['Island regatta', 'Régate des îles', 'Regata de las islas'],
  cape: ['Penguin colony', 'Colonie de manchots', 'Colonia de pingüinos'],
  ardennaise: ['Falcons', 'Faucons', 'Halcones'],
  flandrienne: ['Vintage cars', 'Voitures anciennes', 'Coches clásicos'],
  rio: ['Carnival', 'Carnaval', 'Carnaval'],
}

const locale = (language: string) => (language?.startsWith('fr') ? 1 : language?.startsWith('es') ? 2 : 0)

export function WeeklyWorlds() {
  const { i18n } = useTranslation()
  const lang = locale(i18n.language)
  return (
    <section className="mb-4 min-w-0" data-testid="weekly-worlds">
      <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-text-main">
        <CalendarDays size={16} className="text-accent" aria-hidden="true" />
        {['This week around the world', 'Cette semaine autour du monde', 'Esta semana por el mundo'][lang]}
      </h3>
      <div className="flex snap-x gap-2 overflow-x-auto pb-1 md:grid md:grid-cols-5">
        {featuredRegions(livingWeek()).map((id) => (
          <a
            key={id}
            href={hrefFor({ name: 'route', id: 'world-' + id + '-free' })}
            onClick={() => rememberWorld('world-' + id)}
            className="relative isolate flex min-h-24 w-40 shrink-0 snap-start flex-col justify-end overflow-hidden rounded-xl bg-bg-card p-3 text-white focus-visible:outline-offset-[-4px] md:w-auto"
          >
            <img
              alt=""
              className="absolute inset-0 -z-20 size-full object-cover"
              src={'/ride/thumbs/world-' + id + '.webp'}
            />
            <span className="absolute inset-0 -z-10 bg-gradient-to-t from-black/95 via-black/55 to-black/10" />
            <ArrowUpRight size={17} className="absolute top-2 right-2" aria-hidden="true" />
            <span className="text-xs text-white/85">{OPEN_WORLDS[id].title}</span>
            <strong className="text-sm leading-tight">{shows[id][lang]}</strong>
          </a>
        ))}
      </div>
    </section>
  )
}

export function WorldPercent({ id }: { id: string }) {
  // Never compile unvisited regions just to show a zero in the picker.
  const percent = useMemo(() => {
    const storage = passportStorage()
    try {
      if (!storage?.getItem(explorationKey(id))) return 0
      const w = compiledWorld(id)
      return regionProgress(w, passport(w, storage)).percent
    } catch {
      return 0
    }
  }, [id])
  return (
    <span className="absolute right-1.5 top-1.5 rounded-full bg-black/70 px-2 py-0.5 text-xs text-white tabular-nums">
      {percent}%
    </span>
  )
}

export function EncounterStamp({ world, progress }: { world: CompiledWorld; progress: Exploration }) {
  const { i18n } = useTranslation()
  const lang = locale(i18n.language)
  const site = useMemo(() => encounter(world, i18n.language), [world, i18n.language])
  const [back, flip] = useState(false)
  if (!site) return null
  const unlocked = site.earned(progress)
  const road = world.roads.get(site.road)!.def
  const hidden =
    world.def.stops.some((s) => s.secret && !progress.visited.has(s.name)) && ['secret', 'hidden'].includes(road.id)
  if (unlocked)
    return (
      <button
        type="button"
        className="relative isolate mb-3 flex min-h-44 w-full items-end justify-between gap-3 overflow-hidden rounded-xl border-4 border-[#f4ead1] bg-[#f4ead1] p-4 text-left text-[#213d3b] shadow-sm"
        onClick={() => flip(!back)}
        aria-pressed={back}
      >
        {!back && (
          <>
            <img
              src={'/ride/thumbs/world-' + world.def.id + '.webp'}
              alt=""
              className="absolute inset-0 -z-20 size-full object-cover"
            />
            <span className="absolute inset-0 -z-10 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
          </>
        )}
        <span className={back ? '' : 'text-white'}>
          <span className="block text-xs font-bold tracking-widest uppercase">
            {['Collected postcard', 'Carte postale obtenue', 'Postal conseguida'][lang]}
          </span>
          <strong className="block font-display text-3xl">{back ? site.label : world.def.title}</strong>
          <span className="text-sm">{back ? world.def.name : site.label}</span>
          <span className="mt-2 block text-xs underline">{['Turn over', 'Retourner', 'Dar la vuelta'][lang]}</span>
        </span>
        <span className="rotate-6 self-start border-4 border-dotted border-[#d6bc84] bg-[#fff4d8] p-1">
          <LandmarkSeal size={44} stamp={site.seal} />
        </span>
      </button>
    )
  return (
    <div className="mb-3 flex items-center gap-3 rounded-xl border border-dashed border-border p-3 text-sm text-text-muted">
      <Sparkles size={28} className="shrink-0 rounded-full border p-1" aria-hidden="true" />
      <div>
        <strong>{['Rare encounter', 'Rencontre rare', 'Encuentro excepcional'][lang]}</strong>
        <p>
          {hidden
            ? ['Explore the hidden road', 'Explorez la route secrète', 'Explora el camino secreto'][lang]
            : [`Ride along ${road.name}`, `Empruntez la route ${road.name}`, `Recorre ${road.name}`][lang]}
        </p>
      </div>
    </div>
  )
}

import { ArrowRight, ArrowUpRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { OPEN_WORLDS } from '../../packages/terrae-worlds'
import { WORLD_TOURS } from './scenic-tours'
import { rememberWorld } from './world-selection'

const featured = ['alps', 'japan', 'utah', 'norway']
const highlights = featured.flatMap(id => WORLD_TOURS.filter(item => item.world === id))
const worlds = [...highlights, ...WORLD_TOURS.filter(item => !featured.includes(item.world))]

export function WorldGallery() {
  const { t } = useTranslation()
  return <section className="mt-6">
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="font-display text-xl font-semibold">{t('rideApp.navExplore')}</h2>
      <a href="#/worlds" className="flex min-h-11 items-center gap-2 text-sm font-semibold text-accent">
        {t('rideApp.browseWorlds')} <ArrowRight size={16} aria-hidden="true" />
      </a>
    </div>
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
      {worlds.map(item =>
        <a key={item.id} href="#/worlds" onClick={() => rememberWorld(item.id)}
          className="relative isolate flex aspect-[5/4] items-end justify-between gap-1 overflow-hidden rounded-xl bg-bg-card p-3 font-semibold text-white hover:ring-2 hover:ring-accent focus-visible:outline-accent sm:aspect-video sm:p-4 sm:text-lg">
          <img alt="" loading="lazy" src={'/ride/thumbs/' + item.id + '.webp'} className="absolute inset-0 -z-20 size-full object-cover" />
          <span className="absolute inset-0 -z-10 bg-gradient-to-t from-black/90 via-black/10 to-transparent" />
          {OPEN_WORLDS[item.world].title}
          <ArrowUpRight size={18} className="shrink-0" aria-hidden="true" />
        </a>)}
    </div>
  </section>
}

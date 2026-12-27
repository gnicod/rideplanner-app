import { useState } from 'react'
import { FIELD } from '../components/ui/styles'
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
  const [query, setQuery] = useState('')
  const visible = worlds.filter(item =>
    [item.name, OPEN_WORLDS[item.world].title, ...item.stages.map(stage => stage.name)]
      .join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  return <section className="mt-6">
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="font-display text-xl font-semibold">{t('rideApp.navExplore')}</h2>
      <a href="#/worlds" className="flex min-h-11 items-center gap-2 text-sm font-semibold text-accent">
        {t('rideApp.browseWorlds')} <ArrowRight size={16} aria-hidden="true" />
      </a>
    </div>
    <input type="search" aria-label={t('rideApp.searchLibrary')} placeholder={t('rideApp.searchLibrary')}
      value={query} onChange={event => setQuery(event.target.value)} className={FIELD + ' mb-4'} />
    {!visible.length && <p role="status">{t('rideApp.libraryEmpty')}</p>}
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3">
      {visible.map(item =>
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

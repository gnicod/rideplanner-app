import { ArrowRight, Clock3, Flag } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { CalendarTemplate } from '../lib/race/world-calendar'
import { OPEN_WORLDS } from '../../packages/terrae-worlds'
import { calendarEventStages } from './calendar-courses'
import { CARD } from './ride-ui'
import { previewStage } from './scenic-tours'
import { hrefFor } from './use-hash-route'

export const RACE_GRID = 'mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3'

type RaceCardProps = {
  title: string
  href: string
  cover: string
  stages: number
  time: string
  detail: string
  featured?: boolean
  playedId?: string
  children?: ReactNode
  testId?: string
}

export function RaceCard({ title, href, cover, stages, time, detail, featured, playedId, children, testId }: RaceCardProps) {
  const { t } = useTranslation()
  const action = t(stages === 1 ? 'rideApp.raceHub.enterRace' : 'rideApp.raceHub.enterTour')
  return (
    <article data-race-card className={`${CARD} relative flex h-full min-w-0 flex-col overflow-hidden hover:border-accent focus-within:border-accent`}>
      <div className="relative aspect-[2.4] overflow-hidden">
        <img className="size-full object-cover" loading="lazy" alt="" src={`/ride/thumbs/world-${cover}.webp`} />
        <div className="absolute inset-x-3 top-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-black/75 px-2.5 py-1.5 text-white">
            <Flag size={14} aria-hidden="true" />
            {stages === 1 ? t('rideApp.oneDay') : t('rideApp.stageCount', { count: stages })}
          </span>
          {featured && <span className="rounded-md bg-accent px-2.5 py-1.5 text-accent-foreground">
            {t(stages === 1 ? 'rideApp.raceHub.featuredEvent' : 'rideApp.raceHub.featuredTour')}
          </span>}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-1 p-4">
        <h3 className="font-display text-[22px] font-semibold leading-tight text-text-main">{title}</h3>
        <p className="text-sm leading-snug text-text-muted">{detail}</p>
        {children}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3 text-sm">
          <span className="inline-flex items-center gap-1.5 tabular-nums text-text-muted">
            <Clock3 size={15} aria-hidden="true" />{time}
          </span>
          <a href={href} data-testid={testId} aria-label={action + ' · ' + title}
            className="inline-flex items-center gap-1 font-semibold text-accent after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-4 focus-visible:after:outline-accent">
            {action}
            <ArrowRight size={16} aria-hidden="true" />
          </a>
        </div>
      </div>
      {playedId && <a className="relative flex min-h-11 items-center justify-between border-t border-border px-4 text-sm text-accent hover:underline"
        href={hrefFor({ name: 'race', id: playedId })}>
        <span className="text-text-muted">{t('rideApp.raceHub.playedTag')}</span>
        {t('rideApp.raceHub.viewResults')}
      </a>}
    </article>
  )
}

// Only resolve the selected event on My races. The catalogue reuses profiles across filters.
const previews = new Map<string, ReturnType<typeof previewStage>>()
export function seriesPreview(tpl: CalendarTemplate) {
  const stages = calendarEventStages(tpl)
  const minutes = stages.map(course => {
    let preview = previews.get(course.id)
    if (!preview) {
      preview = previewStage(course)
      previews.set(course.id, preview)
    }
    return preview.durationMin
  })
  const shortest = Math.min(...minutes)
  const longest = Math.max(...minutes)
  // The original standalone routes predate open-world IDs.
  const places = [...new Set(stages.map(stage => {
    if (stage.world) return stage.world.id
    if (stage.style === 'gardena') return 'dolomites'
    if (stage.style === 'galibier') return 'alps'
    return stage.landscape === 'coast' || stage.landscape === 'massif' ? 'catalunya' : stage.landscape
  }))]
  const world = stages.find(s => s.world)?.world?.id ?? places[1] ?? places[0]
  const location = places.map(id => OPEN_WORLDS[id].title).join(' · ')
  const cover = stages[0].id === 'world-ardennes-discovery' ? 'ardennes-discovery' : world
  return { tpl, location, cover, longest, stages: stages.length, time: shortest === longest ? String(longest) : shortest + '–' + longest }
}

const terrainKeys = {
  mountain: 'rideApp.raceHub.terrainMountain',
  hilly: 'rideApp.raceHub.terrainHilly',
  tt: 'rideApp.raceHub.terrainTt',
  flat: 'rideApp.raceHub.terrainFlat',
} as const

export function SeriesCard({ event, ...props }: Pick<RaceCardProps, 'children' | 'featured' | 'playedId' | 'testId'> & {
  event: ReturnType<typeof seriesPreview>
}) {
  const { t } = useTranslation()
  const { tpl, cover, time, stages } = event
  return <RaceCard {...props} title={tpl.name} href={hrefFor({ name: 'raceNew', calendar: tpl.slug })}
    cover={cover} stages={stages} time={t('rideApp.scenicMinutes', { min: time })} detail={event.location + ' · ' + t(terrainKeys[tpl.terrain])} />
}

// Maps every UCR World Calendar event (world-calendar.ts) to real, offline-ready
// TourCourse routes (scenic-tours.ts) so players can enter any classic or stage race
// against a rotating field.

import { parseWorldEvent } from './world-championship'
import type { PersonalityMix } from '../lib/race/riders'
import { CALENDAR_TEMPLATES, type CalendarTemplate, type CalendarTerrain } from '../lib/race/world-calendar'
import { tourCourse, type TourCourse } from './scenic-tours'

export function calendarEventId(year: number, slug: string): string {
  return `cal-${year}-${slug}`
}

export function calendarEventBySlug(slug: string | undefined): CalendarTemplate | undefined {
  if (!slug) return undefined
  return CALENDAR_TEMPLATES.find((t) => t.slug === slug)
}

export function calendarEventMix(terrain: CalendarTerrain): PersonalityMix {
  switch (terrain) {
    case 'mountain': return 'climbers'
    case 'flat': return 'sprinters'
    case 'hilly': return 'chaos'
    case 'tt': return 'balanced'
  }
}

// Lazy route ID specs per event slug (never compiles open worlds on module import)
const EVENT_ROUTE_SPECS: Record<string, ReadonlyArray<readonly [string, 'road' | 'itt']>> = {
  'riviera-opener': [['tour-maresme', 'road']],
  'valencia-classic': [['tour-tossa', 'road']],
  'tour-du-jura': [
    ['tour-chalain', 'itt'],
    ['tour-herisson', 'road'],
    ['tour-faucille', 'road'],
  ],
  'strade-rosse': [['world-tuscany-signature', 'road']],
  'costa-brava': [
    ['tour-maresme', 'road'],
    ['tour-tossa', 'road'],
    ['tour-montseny', 'road'],
    ['tour-garraf', 'road'],
  ],
  'flandria-classic': [['world-atlantic-pass', 'road']],
  'hell-of-brabant': [['world-dales-pass', 'road']],
  'ardenne-arrow': [['world-ardennes-discovery', 'road']],
  'liege-peaks': [['world-ardennes-signature', 'road']],
  'vosges-tour': [
    ['tour-clairvaux', 'road'],
    ['tour-sapins', 'road'],
    ['tour-chalain', 'itt'],
    ['tour-faucille', 'road'],
  ],
  'dolomiti-tour': [
    ['tour-maresme', 'road'],
    ['tour-baume', 'road'],
    ['tour-gardena', 'road'],
    ['tour-garraf', 'itt'],
    ['world-dolomites-highroad', 'road'],
  ],
  'dauphine-peaks': [
    ['tour-herisson', 'road'],
    ['tour-chalain', 'itt'],
    ['tour-galibier', 'road'],
    ['world-alps-highroad', 'road'],
  ],
  'summit-challenge': [['world-provence-signature', 'road']],
  'grande-boucle': [
    ['tour-maresme', 'road'],
    ['tour-uluru', 'road'],
    ['tour-baume', 'road'],
    ['tour-garraf', 'itt'],
    ['tour-galibier', 'road'],
    ['tour-gardena', 'road'],
    ['tour-clairvaux', 'road'],
  ],
  'basque-classic': [['world-pyrenees-signature', 'road']],
  'north-sea-gp': [['world-norway-signature', 'road']],
  'bretagne-classic': [['tour-cingles', 'road']],
  'asturias-tour': [['world-asturias-pass', 'road']],
  'autumn-leaves': [['tour-montserrat', 'road']],
  'paris-autumn': [['world-sweden-discovery', 'road']],
}

/** Resolve the playable TourCourse stages for a calendar event template */
export function calendarEventStages(tpl: CalendarTemplate): TourCourse[] {
  const worlds = parseWorldEvent(tpl.slug)
  const specs = worlds ? [[worlds.route, worlds.discipline] as const] : EVENT_ROUTE_SPECS[tpl.slug]
  if (!specs || specs.length === 0) {
    throw new Error(`Missing course mapping for UCR calendar event: ${tpl.slug}`)
  }
  return specs.map(([routeId, format]) => {
    const base = tourCourse(routeId)
    if (!base) throw new Error(`Unknown tour course '${routeId}' for calendar event '${tpl.slug}'`)
    return {
      id: base.id,
      name: base.name,
      style: base.style,
      landscape: base.landscape,
      lat: base.lat,
      lng: base.lng,
      heights: base.heights,
      district: base.district,
      format,
      ...(base.world ? { world: base.world } : {}),
      get km() { return base.km },
      get ascentM() { return base.ascentM },
    }
  })
}

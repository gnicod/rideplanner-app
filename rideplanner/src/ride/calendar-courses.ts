import { proEvent } from '../lib/race/pro-series'
import { proStages } from './pro-courses'
// Maps every UCR World Calendar event (world-calendar.ts) to real, offline-ready
// TourCourse routes (scenic-tours.ts) so players can enter any classic or stage race
// against a rotating field.

import type { PersonalityMix } from '../lib/race/riders'
import { CALENDAR_TEMPLATES, type CalendarTemplate, type CalendarTerrain } from '../lib/race/world-calendar'
import { WORLD_TOURS, tourCourse, type TourCourse } from './scenic-tours'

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
  'valencia-classic': [['tour-tossa', 'road']],
  'tour-du-jura': [
    ['tour-chalain', 'itt'],
    ['tour-herisson', 'road'],
    ['tour-faucille', 'road'],
  ],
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
  'asturias-tour': [['world-asturias-pass', 'road']],
  'paris-autumn': [['world-sweden-discovery', 'road']],
}

/** Resolve the playable TourCourse stages for a calendar event template */
export function calendarEventStages(tpl: CalendarTemplate): TourCourse[] {
  const event = proEvent(tpl.slug)
  if (event) return proStages(WORLD_TOURS, event)
  const specs = EVENT_ROUTE_SPECS[tpl.slug]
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

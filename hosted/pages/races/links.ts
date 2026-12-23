import type { PageSlug, RacePageData } from './schema'

/**
 * The interface between the static race pages (R1, council/race-pages) and the planner
 * handoffs (R2, council/race-handoff). The pages only link; the planner answers.
 *
 * Race key: the slug for the current edition ("il-lombardia"), slug-year for an archive
 * ("il-lombardia-2026"), so an archive page never opens next year's line.
 *
 * - `/?check=race-<key>`          Check card on the bundled line, never re-routed -> race_check
 * - `/?race=<key>`                Open in planner: the same line as an imported route, 0 routing calls -> race_to_plan
 * - `/?race=<key>&fly=finale`     The flight, paused at the final 20 km -> race_fly
 * - `/?race=<key>&fit=1`          Our line's FIT (Il_Lombardia_2026_243km.fit) -> race_fit
 * - `/?col=<id>`                  The curated col's sheet (Tour cols page)
 */
export const raceKey = (page: Pick<RacePageData, 'slug' | 'year' | 'current'>): string =>
  page.current ? page.slug : `${page.slug}-${page.year}`

export const raceLinks = (page: Pick<RacePageData, 'slug' | 'year' | 'current'>) => {
  const key = raceKey(page)
  return {
    check: `/?check=race-${key}`,
    planner: `/?race=${key}`,
    fly: `/?race=${key}&fly=finale`,
    fit: `/?race=${key}&fit=1`,
  }
}

export const colLink = (colId: string) => `/?col=${encodeURIComponent(colId)}`

/**
 * Aggregate counters, per slug and day (backend check-events, race_events table). No cookies,
 * no IP, no user row. R1 sends race_view from the page; R2 sends the others from the app with
 * the same body. Unknown slugs are dropped by the backend allowlist (RACE_SLUGS)
 */
export const RACE_EVENTS = ['race_view', 'race_check', 'race_to_plan', 'race_fit', 'race_fly'] as const
export type RaceEventName = (typeof RACE_EVENTS)[number]

/** Same origin on every host that serves the pages (nginx proxies /api/ to the backend) */
export const RACE_EVENT_PATH = '/api/v1/check-events'

export const raceEventBody = (event: RaceEventName, slug: PageSlug) => JSON.stringify({ event, slug })

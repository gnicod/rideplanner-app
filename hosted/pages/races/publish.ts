/**
 * The founder's publish switch for the race pages (gate 3 in race-pages-decision.md).
 *
 * OFF (the default): every race page and the hub render `noindex, nofollow`, the sitemap
 * holds only / and /about, the hub lists nothing and /about has no "Races" link. The pages
 * still build and answer their URLs (the founder's dark sample: /races/tour-de-france/2026).
 *
 * ON: a page is live when its own `published` is true too (one boolean per page, so the
 * founder keeps a veto and an organiser's notice takes one push).
 *
 * Flip it with one line here (RACE_PAGES_PUBLISH_DEFAULT = true, a data push), or per build
 * with the env RACE_PAGES_PUBLISH=1 (on) / =0 (off), which wins over the constant.
 */
export const RACE_PAGES_PUBLISH_DEFAULT = false

export function publishSwitch(env: Record<string, string | undefined> = {}): boolean {
  const v = env.RACE_PAGES_PUBLISH
  if (v === '1') return true
  if (v === '0') return false
  return RACE_PAGES_PUBLISH_DEFAULT
}

/** Build options read from the env in races/vite-plugin.ts */
export interface RaceBuildOptions {
  /** The global switch (above) */
  publish: boolean
  /**
   * Preview only (RACE_PAGES_PREVIEW=1, and the dev server): the hub also lists dark pages,
   * marked, so they can be looked at. The pages stay noindex. Never set on a deploy build
   */
  preview: boolean
  /** Also build the synthetic race fixture (RACE_PAGES_FIXTURES=1, and the dev server) */
  fixtures: boolean
  /** YYYY-MM-DD the date state is computed for ("Raced on" vs the long date): the build day */
  today: string
}

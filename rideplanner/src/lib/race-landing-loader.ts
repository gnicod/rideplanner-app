// The race landing's data (council 24, RL1), loaded when a race page's "Open in RidePlanner"
// lands, never with the app: the line's landing file (races/landing/<key>.json, written by the
// line builder: race day, climbs, the organiser's timetable, the dated line changes, the road
// counts) and the race page's own copy (its disclaimer and path prefix). Each is its own lazy
// chunk: a rider who never opens a race downloads none of it, and the app never bundles the
// facts or the road features.

import type { RaceLandingFile } from './race-landing'
import { raceLineSource } from './race-line-loader'

type Lang = 'en' | 'fr' | 'es'

const FILES = import.meta.glob('../../races/landing/*.json', { import: 'default' }) as Record<string, () => Promise<RaceLandingFile>>

export interface RaceLandingData extends RaceLandingFile {
  /** The race page's disclaimer, per language, the organiser filled in; null for a line without one */
  disclaimer: Record<Lang, string> | null
  /** The race page's own path prefix per language ("/races", "/fr/courses") */
  pageBase: Record<Lang, string> | null
}

/** Everything the landing shows for a bundled line key ("il-lombardia-2026"). Throws when the line has no landing file */
export async function loadRaceLanding(lineKey: string): Promise<RaceLandingData> {
  const load = FILES[`../../races/landing/${lineKey}.json`]
  if (!load) throw new Error(`No landing file for ${lineKey}`)
  const [file, copy] = await Promise.all([load(), import('../../races/copy').catch(() => null)])
  const source = raceLineSource(lineKey)
  let disclaimer: Record<Lang, string> | null = null
  let pageBase: Record<Lang, string> | null = null
  if (copy) {
    pageBase = { en: copy.RACE_COPY.en.base, fr: copy.RACE_COPY.fr.base, es: copy.RACE_COPY.es.base }
    if (source) {
      try {
        const of = (l: Lang) => copy.fill(copy.RACE_COPY[l].race.disclaimerOrganiser, { organiser: source.organiser })
        disclaimer = { en: of('en'), fr: of('fr'), es: of('es') }
      } catch {
        disclaimer = null
      }
    }
  }
  return { ...file, disclaimer, pageBase }
}

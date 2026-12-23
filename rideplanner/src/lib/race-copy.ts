// The app-side race strings (spec: race-pages-decision.md, "Final strings"; the source credit
// from the founder's official-GPX directive, 2026-10-02). The race pages' copy lives in
// races/copy.ts (R1, council/race-pages), which carries the same `cardHeader`: once that file is
// on master this one imports from it, and R1 adds `sourceOfficial` below to the page copy.

type Lang = 'en' | 'fr' | 'es'

const CARD_HEADER: Record<Lang, string> = {
  en: 'Our line through the published towns · {race} {year}',
  fr: 'Notre tracé par les villes publiées · {race} {year}',
  es: 'Nuestro trazado por las localidades publicadas · {race} {year}',
}

/**
 * The source credit for a line built from the organiser's official GPX (founder directive): on
 * the page with a link to the organiser's page, and as the Check card's label. Race names in
 * text only, no logos. Strings pending Camille's check
 */
const SOURCE_OFFICIAL: Record<Lang, string> = {
  en: 'Route: official GPX published by {organiser}',
  fr: 'Parcours : GPX officiel publié par {organiser}',
  es: 'Recorrido: GPX oficial publicado por {organiser}',
}

/** The credit for the route the organiser published on Strava (founder directive 2026-10-03, draft) */
const SOURCE_STRAVA: Record<Lang, string> = {
  en: 'Route as published by the organiser on Strava',
  fr: 'Parcours tel que publié par l\'organisateur sur Strava',
  es: 'Recorrido tal como lo publicó el organizador en Strava',
}

const langOf = (language: string | undefined): Lang => {
  const l = (language ?? 'en').slice(0, 2)
  return l === 'fr' || l === 'es' ? l : 'en'
}

/** Race names that change with the language (the others read the same everywhere) */
const RACE_NAMES: Record<string, Record<Lang, string>> = {
  'ronde-van-vlaanderen': { en: 'Tour of Flanders', fr: 'Tour des Flandres', es: 'Tour de Flandes' },
  'tour-de-france': { en: 'Tour de France', fr: 'Tour de France', es: 'Tour de Francia' },
}

/**
 * The Check card's label on a race line: "Our line through the published towns · Il Lombardia
 * 2026". `race` is the line's own title name, used when the slug has no translated name
 */
export function raceCardHeader(language: string | undefined, slug: string, race: string, year: number): string {
  const lang = langOf(language)
  const name = RACE_NAMES[slug]?.[lang] ?? race
  return CARD_HEADER[lang].replace('{race}', name).replace('{year}', String(year))
}

/** "Route: official GPX published by RCS Sport" in the rider's language */
export function raceSourceCredit(language: string | undefined, organiser: string, kind: 'official-gpx' | 'organiser-strava' = 'official-gpx'): string {
  if (kind === 'organiser-strava') return SOURCE_STRAVA[langOf(language)]
  return SOURCE_OFFICIAL[langOf(language)].replace('{organiser}', organiser)
}

/** The Check card's label on an official line: "Route: official GPX published by A.S.O. · Paris-Roubaix 2027" */
export function raceOfficialCardHeader(language: string | undefined, slug: string, race: string, year: number, organiser: string, kind: 'official-gpx' | 'organiser-strava' = 'official-gpx'): string {
  const lang = langOf(language)
  const name = RACE_NAMES[slug]?.[lang] ?? race
  return `${raceSourceCredit(language, organiser, kind)} · ${name} ${year}`
}

/** The race's display name for a line title "Il Lombardia 2026" -> { race, year } */
export function raceTitleParts(title: string): { race: string; year: number } | null {
  const m = /^(.*\S)\s+(\d{4})$/.exec(title.trim())
  return m ? { race: m[1], year: Number(m[2]) } : null
}

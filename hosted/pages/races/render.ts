import { ABOUT_COPY } from '../about/copy'
import { ABOUT_TOKENS, PUBLIC_ORIGIN, minifyCss, tokensFromIndexCss } from '../about/render'
import { RACE_COPY, RACE_NAMES, ROAD_FEATURES_COPY, fill, type RaceCopy } from './copy'
import { colLink, raceKey, raceLinks } from './links'
import { renderPalette } from './palette'
import type { RaceBuildOptions } from './publish'
import { finaleProfile, heroProfile, kmStrip, layoutMap, mapSvg } from './race-graphics'
import { glyphSprite, renderRoadFeatures } from './road-features-section'
import type { RoadFeatureSet } from '../src/lib/road-features'
import { SAMPLE_SLUG, unknownDataKeys, type ColsPage, type CuratedData, type RaceClimb, type RaceLang, type RaceLinePage, type RacePageData } from './schema'

/**
 * The static race pages (en, fr, es): the hub, one page per race edition, rendered at build
 * like /about (races/vite-plugin.ts emits them as plain assets). No app bundle: the only JS is
 * the theme snippet. Pure functions (no node APIs),
 * so src/lib/race-pages.test.ts runs them as they are.
 */

export const RACE_LANGS: RaceLang[] = ['en', 'fr', 'es']

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// ---------------------------------------------------------------- paths and state

export const hubPath = (lang: RaceLang) => RACE_COPY[lang].base

export const pagePath = (page: Pick<RacePageData, 'slug' | 'year' | 'current'>, lang: RaceLang) =>
  `${RACE_COPY[lang].base}/${page.slug}${page.current ? '' : `/${page.year}`}`

/** dist file of a clean URL: /races/x -> races/x/index.html (nginx answers the clean URL) */
export const fileOf = (path: string) => `${path.slice(1)}/index.html`

/**
 * Public path of a page's share card (races/og-card.ts): one PNG per edition and language under
 * /races/og/ (the dot keeps it out of nginx's clean-URL location; the PWA never precaches races/)
 */
export const ogImagePath = (page: Pick<RacePageData, 'slug' | 'year'>, lang: RaceLang) => `/races/og/${page.slug}-${page.year}-${lang}.png`

export const canonical = (path: string) => `${PUBLIC_ORIGIN}${path}`

/** Rows Léa has not verified yet (cols pages): any one keeps the page from going live */
export const unverifiedRows = (page: RacePageData) =>
  page.kind === 'cols' ? page.cols.filter((c) => !c.verified).map((c) => c.name) : page.line.climbs.filter((c) => !c.verified).map((c) => c.name)

/**
 * Live = the founder's switch AND the page's own boolean AND every row verified. The
 * synthetic fixture never is
 */
export const isLive = (page: RacePageData, opts: Pick<RaceBuildOptions, 'publish'>) =>
  opts.publish && page.published && page.slug !== SAMPLE_SLUG && unverifiedRows(page).length === 0

/** The pages the hub lists: live ones (and, in a preview build only, the dark ones too) */
export const hubPages = (pages: RacePageData[], opts: Pick<RaceBuildOptions, 'publish' | 'preview'>) =>
  pages.filter((p) => isLive(p, opts) || opts.preview)

/** The hub is indexable (and linked from /about) only when it lists a live page */
export const isHubLive = (pages: RacePageData[], opts: Pick<RaceBuildOptions, 'publish'>) =>
  pages.some((p) => isLive(p, opts))

/** Raced (its last day is before the build day): computed at build, never a countdown */
export const isPast = (page: Pick<RacePageData, 'startDate' | 'endDate'>, today: string) =>
  (page.endDate ?? page.startDate) < today

export function checkPages(pages: RacePageData[]): void {
  const seen = new Set<string>()
  for (const p of pages) {
    const key = pagePath(p, 'en')
    if (seen.has(key)) throw new Error(`races: two pages answer ${key}`)
    seen.add(key)
    if (p.slug === SAMPLE_SLUG && p.published) throw new Error('races: the synthetic fixture can never be published')
    // A page with an unverified row can't be published: the data push fails instead
    const unverified = unverifiedRows(p)
    if (p.published && unverified.length) throw new Error(`races: ${key} is published with unverified rows: ${unverified.join(', ')}`)
    // No organiser figure has a place to go: any key outside the schema fails the build
    const unknown = unknownDataKeys(p)
    if (unknown.length) throw new Error(`races: ${key}: fields outside the schema: ${unknown.join(', ')}`)
    // Whose line it is, said by the eyebrow: required, and 'organiser' only on the organiser's route
    if (p.kind === 'race') {
      const src = (p.line as { source?: unknown }).source
      if (src !== 'organiser' && src !== 'ours') throw new Error(`races: ${key}: line.source must be 'organiser' or 'ours' (got ${String(src)})`)
      // 'organiser' only on the organiser's route; 'ours' may still credit the file it came from (Léa review 4)
      if (src === 'organiser' && !p.source) throw new Error(`races: ${key}: line.source 'organiser' contradicts the page (no organiser source)`)
      if (p.line.final20Grades.length !== 20 || p.line.final20Grades.some((g) => !Number.isFinite(g))) throw new Error(`races: ${key}: final20Grades must hold 20 measured values`)
    }
    for (const d of [p.updated, p.announced, p.startDate, p.endDate].filter(Boolean) as string[])
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error(`races: ${key}: bad date ${d}`)
  }
}

// ---------------------------------------------------------------- locale formats

const LOCALE: Record<RaceLang, string> = { en: 'en-GB', fr: 'fr-FR', es: 'es-ES' }

const utc = (iso: string) => new Date(`${iso}T12:00:00Z`)

/** Locale number; `digits` = 1 always shows one decimal (17.0 km, 6.0 %), like the app's toFixed(1) */
export function num(n: number, lang: RaceLang, digits = 0): string {
  return new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n)
}

/** "Saturday 10 October 2026" / "samedi 10 octobre 2026" / "sábado, 10 de octubre de 2026" */
export function longDate(iso: string, lang: RaceLang): string {
  const f = new Intl.DateTimeFormat(LOCALE[lang], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  if (lang !== 'en') return f.format(utc(iso))
  const part = (type: string) => f.formatToParts(utc(iso)).find((p) => p.type === type)?.value
  return `${part('weekday')} ${part('day')} ${part('month')} ${part('year')}`
}

/** "23 October 2025" (no weekday): the announcement date */
export function plainDate(iso: string, lang: RaceLang): string {
  return new Intl.DateTimeFormat(LOCALE[lang], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(utc(iso))
}

/** One day: the long date. A stage race: "4–26 July 2026" */
export function raceDate(page: Pick<RacePageData, 'startDate' | 'endDate'>, lang: RaceLang): string {
  if (!page.endDate) return longDate(page.startDate, lang)
  const f = new Intl.DateTimeFormat(LOCALE[lang], { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  return f.formatRange(utc(page.startDate), utc(page.endDate)).replace(/\s–\s/, '–')
}

/** The date line: "Raced on …" once it is over, else the date itself */
export const dateLine = (page: RacePageData, lang: RaceLang, today: string) =>
  isPast(page, today) ? fill(RACE_COPY[lang].race.datePast, { date: raceDate(page, lang) }) : raceDate(page, lang)

// ---------------------------------------------------------------- text per page

const raceName = (page: RacePageData, lang: RaceLang) => RACE_NAMES[page.slug][lang]

/** The organiser's file snapped to roads by us: our line, with the organiser's credit (Léa review 4) */
export const isSnappedLine = (page: RacePageData): boolean => page.kind === 'race' && !!page.source && page.line.source === 'ours'

/**
 * The page's disclaimer: our routed line, the organiser's route, or the organiser's file we
 * snapped (Camille's snapped line, then the organiser disclaimer's non-affiliation sentences,
 * which must never drop)
 */
export function raceDisclaimer(page: RaceLinePage, lang: RaceLang): string {
  const c = RACE_COPY[lang].race
  if (!page.source) return fill(c.disclaimer, { organiser: page.organiser })
  const organiser = fill(c.disclaimerOrganiser, { organiser: page.organiser })
  if (page.line.source !== 'ours') return organiser
  const affiliation = organiser.slice(organiser.indexOf('. ') + 2)
  return `${c.disclaimerSnapped} ${affiliation}`
}

export function pageTitle(page: RacePageData, lang: RaceLang): string {
  const c = RACE_COPY[lang]
  if (page.kind === 'cols') return fill(c.cols.title, { year: page.year })
  if (isSnappedLine(page)) return fill(c.race.titleSnapped, { race: raceName(page, lang), year: page.year })
  return fill(page.source ? c.race.titleOrganiser : c.race.title, { race: raceName(page, lang), year: page.year })
}

export function pageDescription(page: RacePageData, lang: RaceLang): string {
  const c = RACE_COPY[lang]
  if (page.kind === 'cols') return fill(c.cols.description, { year: page.year })
  if (isSnappedLine(page)) return fill(c.race.descriptionSnapped, { race: raceName(page, lang), year: page.year })
  return fill(page.source ? c.race.descriptionOrganiser : c.race.description, { race: raceName(page, lang), year: page.year, start: page.start.name, finish: page.finish.name })
}

export function pageH1(page: RacePageData, lang: RaceLang): string {
  const c = RACE_COPY[lang]
  if (page.kind === 'cols') return fill(c.cols.h1, { year: page.year })
  return fill(c.race.h1, { race: raceName(page, lang), year: page.year, start: page.start.name, finish: page.finish.name })
}

/** The breadcrumb / hub name of a page: "Tour de France 2026" */
export const eventName = (page: RacePageData, lang: RaceLang) => `${raceName(page, lang)} ${page.year}`

/** Listed sides of the curated cols a cols page names (the hub's "m with listed sides") */
export function colsWithSides(page: ColsPage, curated: CuratedData): number {
  return page.cols.filter((c) => c.colId && !c.noSides && (curated.sides[c.colId]?.length ?? 0) > 0).length
}

export function hubCard(page: RacePageData, lang: RaceLang, curated: CuratedData): string {
  const c = RACE_COPY[lang].hub
  const base = { race: raceName(page, lang), date: raceDate(page, lang) }
  if (page.kind === 'cols') return fill(c.cardCols, { ...base, n: page.cols.length, m: colsWithSides(page, curated) })
  return fill(c.card, { ...base, km: num(page.line.km, lang, 1), gain: num(page.line.gain, lang) })
}

// Figures never break inside a value at 360 px: "{km} km" and "D+ {gain} m" each sit in a
// no-wrap span. Marked before filling, then escaped, then turned into spans
const NW_OPEN = '\u0001'
const NW_CLOSE = '\u0002'
const markFigures = (template: string) =>
  template.replace(/\{km\} km/g, `${NW_OPEN}{km} km${NW_CLOSE}`).replace(/D\+ \{gain\} m/g, `${NW_OPEN}D+ {gain} m${NW_CLOSE}`)

/** fill + escape, with the figures in no-wrap spans (HTML out) */
export function fillFigures(template: string, vars: Record<string, string | number>): string {
  return esc(fill(markFigures(template), vars)).split(NW_OPEN).join('<span class="nw">').split(NW_CLOSE).join('</span>')
}

/** The hub card as HTML, figures in no-wrap spans */
export function hubCardHtml(page: RacePageData, lang: RaceLang, curated: CuratedData): string {
  const c = RACE_COPY[lang].hub
  const base = { race: raceName(page, lang), date: raceDate(page, lang) }
  if (page.kind === 'cols') return esc(fill(c.cardCols, { ...base, n: page.cols.length, m: colsWithSides(page, curated) }))
  return fillFigures(c.card, { ...base, km: num(page.line.km, lang, 1), gain: num(page.line.gain, lang) })
}

// ---------------------------------------------------------------- structured data

/**
 * JSON-LD: a SportsEvent and a BreadcrumbList. Deliberately NO organizer, image, offers or
 * performer (no implied affiliation) and no figure of any kind
 */
export function raceJsonLd(page: RacePageData, lang: RaceLang): object[] {
  const url = canonical(pagePath(page, lang))
  const event: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'SportsEvent',
    name: eventName(page, lang),
    startDate: page.startDate,
    ...(page.endDate ? { endDate: page.endDate } : {}),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: {
      '@type': 'Place',
      name: page.start.name,
      address: { '@type': 'PostalAddress', addressLocality: page.start.locality, addressCountry: page.start.country },
    },
    sport: 'Road cycling',
    url,
    description: pageDescription(page, lang),
    inLanguage: lang,
  }
  const crumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: RACE_COPY[lang].hub.h1, item: canonical(hubPath(lang)) },
      { '@type': 'ListItem', position: 2, name: eventName(page, lang), item: url },
    ],
  }
  return [event, crumbs]
}

/** `</script>` can never close the JSON-LD block early */
const ldScript = (data: object) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`

// ---------------------------------------------------------------- page parts

const THEME_SNIPPET = '<script>try{var t=localStorage.getItem(\'theme\');if(t===\'dark\'||(!t&&matchMedia(\'(prefers-color-scheme: dark)\').matches))document.documentElement.classList.add(\'dark\')}catch(e){}</script>'

interface Head {
  lang: RaceLang
  title: string
  description: string
  /** The page's path in each language */
  paths: Record<RaceLang, string>
  live: boolean
  css: string
  jsonLd: object[]
  /** The page's share card (races/og-card.ts); absent: the /about card */
  ogImage?: { path: string; alt: string }
}

function head(h: Head): string {
  const url = canonical(h.paths[h.lang])
  const alternates = RACE_LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${canonical(h.paths[l])}">`).join('')
  return `<!doctype html>
<html lang="${h.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(h.title)}</title>
<meta name="description" content="${esc(h.description)}">
${h.live ? '' : '<meta name="robots" content="noindex, nofollow">\n'}<link rel="canonical" href="${url}">
${alternates}<link rel="alternate" hreflang="x-default" href="${canonical(h.paths.en)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="RidePlanner">
<meta property="og:title" content="${esc(h.title)}">
<meta property="og:description" content="${esc(h.description)}">
<meta property="og:url" content="${url}">
<meta property="og:locale" content="${ABOUT_COPY[h.lang].ogLocale}">
<meta property="og:image" content="${PUBLIC_ORIGIN}${h.ogImage?.path ?? `/about/og-${h.lang}.png`}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
${h.ogImage ? `<meta property="og:image:alt" content="${esc(h.ogImage.alt)}">\n` : ''}<meta name="twitter:card" content="summary_large_image">
${h.ogImage ? `<meta name="twitter:image" content="${PUBLIC_ORIGIN}${h.ogImage.path}">\n` : ''}
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<meta name="theme-color" content="#eef0f3" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0f1216" media="(prefers-color-scheme: dark)">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700&family=Geist:wght@400;600&display=swap" rel="stylesheet">
${THEME_SNIPPET}
<style>${h.css}</style>
${h.jsonLd.map(ldScript).join('')}
</head>`
}

const LANG_NAMES: Record<RaceLang, string> = { en: 'English', fr: 'Français', es: 'Español' }

function bar(lang: RaceLang, paths: Record<RaceLang, string>, onBand = false): string {
  const a = ABOUT_COPY[lang]
  const langLinks = RACE_LANGS.map((l) => `<a class="lang" href="${paths[l]}" hreflang="${l}" lang="${l}"${l === lang ? ' aria-current="page"' : ''}>${l.toUpperCase()}</a>`).join('')
  // On the ink band "Plan a route" is outlined: the race CTA is the only magenta in view
  return `<header class="wrap bar"><a class="brand" href="${a.path}"><img src="/favicon.svg" alt="" width="28" height="28">RidePlanner</a><nav aria-label="${esc(a.langNav)}">${langLinks}<a class="btn ${onBand ? 'btn-o' : 'btn-primary'} btn-sm" href="/">${esc(a.ctaPlan)}</a></nav></header>`
}

function foot(lang: RaceLang, paths: Record<RaceLang, string>, hubLinked: boolean): string {
  const a = ABOUT_COPY[lang]
  const langs = RACE_LANGS.map((l) => `<li><a href="${paths[l]}" hreflang="${l}" lang="${l}"${l === lang ? ' aria-current="page"' : ''}>${LANG_NAMES[l]}</a></li>`).join('')
  const hub = hubLinked ? `<li><a href="${hubPath(lang)}">${esc(a.footRaces)}</a></li>` : ''
  return `<footer><div class="wrap"><div class="fcols"><div><a class="brand" href="${a.path}"><img src="/favicon.svg" alt="" width="28" height="28">RidePlanner</a><p class="muted">${esc(a.footLine)}</p></div><ul><li><a href="/">${esc(a.ctaPlan)}</a></li>${hub}<li><a href="${a.path}">${esc(a.footAbout)}</a></li><li><a href="/third-party-licenses.txt">${esc(a.footLicences)}</a></li></ul><ul aria-label="${esc(a.langNav)}">${langs}</ul></div><p class="credits">${esc(raceCredits(lang))}</p></div></footer>`
}

/** The /about credits without the weather credit: race pages show no weather */
export const raceCredits = (lang: RaceLang) => ABOUT_COPY[lang].credits.split(' · ').filter((s) => !/Open-Meteo/.test(s)).join(' · ')

function crumbs(page: RacePageData, lang: RaceLang, sub?: string): string {
  const c = RACE_COPY[lang]
  const event = sub
    ? `<a href="${pagePath(page, lang)}">${esc(eventName(page, lang))}</a><span aria-hidden="true">›</span><span aria-current="page">${esc(sub)}</span>`
    : `<span aria-current="page">${esc(eventName(page, lang))}</span>`
  return `<nav class="crumbs" aria-label="${esc(c.breadcrumb)}"><a href="${hubPath(lang)}">${esc(c.hub.h1)}</a><span aria-hidden="true">›</span>${event}</nav>`
}

function sideLine(cl: RaceClimb, c: RaceCopy, lang: RaceLang): string {
  const s = cl.side
  if (s.kind === 'notListed') return c.race.sideNotListed
  if (s.kind === 'noSides') return c.race.noSides[s.country]
  const vars = { place: s.side.place, len: num(s.side.lengthKm, lang, 1), avg: num(s.side.avgPct, lang, 1) }
  // Gradient only for a listed side; a max only over 500 m or more, never "≈"
  if (s.side.steepest500Pct == null || s.side.lengthKm < 0.5) return fill(c.race.sideListedNoMax, vars)
  return fill(c.race.sideListed, { ...vars, max: num(s.side.steepest500Pct, lang, 1) })
}

/** "Route as published by the organiser on Strava", linked to the organiser's route page */
function sourceCredit(page: RaceLinePage, c: RaceCopy): string {
  if (!page.source) return ''
  const text = page.source.kind === 'organiser-strava' ? c.race.sourceStrava : fill(c.race.sourceOfficial, { organiser: page.organiser })
  return `<p data-source="${page.source.kind}"><a class="srclink" href="${esc(page.source.url)}" rel="nofollow noopener">${esc(text)}</a></p>`
}

/** The H1 keeps today's text (SEO): "{race} {year}" then "{start} → {finish}" as a second span */
function heroH1(page: RaceLinePage, lang: RaceLang): string {
  const full = pageH1(page, lang)
  const head = `${raceName(page, lang)} ${page.year}`
  const rest = full.startsWith(head) ? full.slice(head.length).replace(/^\s*·\s*/, '') : ''
  return `<h1>${esc(head)}${rest ? `<span class="ft"><span class="vh"> · </span>${esc(rest)}</span>` : ''}</h1>`
}

/** "5.5 km to go" with the number as the figure: "à <b>5,5</b> km de l'arrivée" (escaped HTML) */
function toGoHtml(km: number, lang: RaceLang): string {
  const [pre, post] = RACE_COPY[lang].race.toGo.split('{km}')
  return `${pre ? `<small>${esc(pre.trim())}</small> ` : ''}<b>${esc(num(km, lang, 1))}</b>${post ? ` <small>${esc(post.trim())}</small>` : ''}`
}

/** A climb's summit height from the road features (our DEM), matched by name and km */
function summitEle(cl: RaceClimb, features?: RoadFeatureSet): number | undefined {
  return features?.summits.find((s) => s.name === cl.name && Math.abs(s.atM - cl.km * 1000) < 200)?.eleM
}

const fig = (value: string, label: string) => `<div class="fig"><dt>${esc(label)}</dt><dd class="nw">${value}</dd></div>`

/** The last climb's summit, km to go (one decimal, the card's rounding) */
export const lastSummitToGo = (line: RaceLinePage['line']) => {
  const last = line.climbs.reduce<RaceClimb | null>((a, b) => (!a || b.km > a.km ? b : a), null)
  return last ? Number((line.km - last.km).toFixed(1)) : null
}

export interface RaceMainParts {
  band: string
  main: string
}

function racePageParts(page: RaceLinePage, lang: RaceLang, today: string, features?: RoadFeatureSet): RaceMainParts {
  const c = RACE_COPY[lang]
  const name = raceName(page, lang)
  const links = raceLinks(page)
  const l = page.line
  const climbs = [...l.climbs].sort((a, b) => a.km - b.km)
  const toGoLast = lastSummitToGo(l)
  const eyebrow = l.source === 'organiser' ? c.race.eyebrowOrganiser : c.race.eyebrowOurLine
  const notPublished = page.nextNotPublished
    ? `<p class="note">${esc(fill(c.race.notPublished, { next: `${name} ${page.nextNotPublished}`, year: page.year }))}</p>`
    : ''
  const figs = [
    fig(`<b>${esc(num(l.km, lang, 1))}</b><small>km</small>`, c.race.figDistance),
    fig(`<b>${esc(num(l.gain, lang))}</b><small>m</small>`, c.race.figClimbing),
    fig(`<b>${climbs.length}</b>`, c.race.figClimbs),
    ...(toGoLast !== null ? [fig(toGoHtml(toGoLast, lang), c.race.figLastSummit)] : []),
  ].join('')
  const ctas = (cls: string) => `<a class="btn btn-primary" href="${links.check}" data-cta="check">${esc(c.race.ctaOpen)}</a><a class="btn ${cls}" href="${links.fit}" data-cta="fit"><svg aria-hidden="true"><use href="#rf-fit"/></svg>${esc(c.race.ctaFit)}</a>`

  const mapClimbs = climbs.map((cl, i) => ({ n: i + 1, km: cl.km }))
  const towns = { start: page.start.name, finish: page.finish.name }
  const mapAlt = fill(c.race.mapAlt, { start: page.start.name, finish: page.finish.name, km: num(l.km, lang, 1), n: climbs.length })
  const map = l.outline.length >= 2
    ? `<div class="mapc">${mapSvg(layoutMap(l.outline, l.km, mapClimbs, towns, 520, 360, 36), 'md', mapAlt)}${mapSvg(layoutMap(l.outline, l.km, mapClimbs, towns, 360, 260, 30), 'mp', null)}</div>`
    : ''
  const labels = climbs.map((cl, i) => ({ n: i + 1, km: cl.km, name: cl.name }))
  const dock = `<div class="hp"><div class="hph"><h2>${esc(c.race.elevation)}</h2><span class="lg" aria-hidden="true">${[0, 1, 2, 3, 4, 5].map((g) => `<span><i class="g${g}"></i>${g === 0 ? esc(c.race.legendDescent) : ['', '±1%', '1–4', '4–7', '7–11', '11%+'][g]}</span>`).join('')}</span></div>${heroProfile(l.profile, l.km, labels, { alt: fill(c.race.profileAlt, { km: num(l.km, lang, 1) }), finalZone: c.race.finalZone, lang })}</div>`

  const band = `<div class="hero"><div class="hl"><p class="date">${esc(dateLine(page, lang, today))}</p>
${heroH1(page, lang)}
<p class="eye">${esc(eyebrow)}</p>
<dl class="figs">${figs}</dl>
<div class="ctas">${ctas('btn-o')}</div></div>
${map}${dock}</div>`

  // Climbs: one card, no gradient (no listed sides in Italy: said once)
  const noSides = climbs.find((cl) => cl.side.kind === 'noSides')
  const inFinale = (cl: RaceClimb) => l.km - cl.km <= 20
  const rows = climbs.map((cl, i) => {
    const second = climbs.slice(0, i).some((o) => o.name === cl.name)
    const ele = summitEle(cl, features)
    return `<li${inFinale(cl) ? ' class="fin"' : ''}><span class="n" aria-hidden="true">${i + 1}</span><span class="nm">${esc(cl.name)}${second ? ` <span class="sec">${esc(c.race.secondPass)}</span>` : ''}</span><span class="km nw">km ${esc(num(cl.km, lang, 1))}</span><span class="tg nw">${esc(fill(c.race.toGo, { km: num(Number((l.km - cl.km).toFixed(1)), lang, 1) }))}</span><span class="el nw">${ele !== undefined ? esc(fill(c.race.summitElev, { elev: num(ele, lang) })) : ''}</span>${inFinale(cl) ? `<span class="chip">${esc(c.race.finalZone)}</span>` : '<span></span>'}</li>`
  }).join('')
  const sideNote = noSides && noSides.side.kind === 'noSides'
    ? `<p class="note">${esc(`${c.race.noSides[noSides.side.country]}. ${page.source ? c.race.noSidesNoteOrganiser : c.race.noSidesNote}`)}</p>`
    : ''
  // Listed sides (France, Spain) keep their line once, under the card: never on a row (Léa)
  const listedSides = climbs.filter((cl) => cl.side.kind === 'listed' || cl.side.kind === 'notListed')
  const sidesNote = listedSides.length ? `<ul class="sidesn">${listedSides.map((cl) => `<li>${esc(cl.name)}: ${esc(sideLine(cl, c, lang))}</li>`).join('')}</ul>` : ''

  // The finale card
  const window = l.km - 20
  const finaleClimbs = climbs.map((cl, i) => ({ cl, n: i + 1 })).filter(({ cl }) => cl.km > window)
  const flabels = finaleClimbs.map(({ cl, n }) => {
    const ele = summitEle(cl, features)
    return { n, km: cl.km, name: cl.name, ...(ele !== undefined ? { ele: `${num(ele, lang)} m` } : {}) }
  })
  const bounds = l.final20Stretches.slice(1).map((s) => s.fromM / 1000)
  const ffig = (value: string, label: string) => `<div><b class="nw">${value}</b><small>${esc(label)}</small></div>`
  const finale = `<section aria-labelledby="h-finale"><div class="sh"><h2 id="h-finale">${esc(c.race.finaleHeading)}</h2><p class="note">${esc(c.race.finaleLead)}</p></div>
<div class="fcard"><div class="fhead"><div class="ffig">${ffig(`D+ ${esc(num(l.final20Gain, lang))} m`, c.race.finalZone)}${ffig(String(finaleClimbs.length), c.race.finaleClimbs)}${toGoLast !== null ? `<div><span class="nw tgf">${toGoHtml(toGoLast, lang)}</span><small>${esc(c.race.figLastSummit)}</small></div>` : ''}</div><a class="btn btn-l" href="${links.fly}" data-cta="fly"><svg aria-hidden="true"><use href="#rf-play"/></svg>${esc(c.race.ctaFly)}</a></div>
<figure class="pf fp">${finaleProfile(l.profile, l.km, flabels, bounds, lang)}${kmStrip(l.final20Grades, { alt: c.race.stripAlt, axisToGo: c.race.axisToGo, axisFinish: c.race.axisFinish, lang })}</figure></div>
${features ? renderPalette(page, features, lang, { raceKey: raceKey(page), roadPath: roadPath(page, lang), toGoHtml: (m) => toGoHtml(Number((m / 1000).toFixed(1)), lang), coverage: fill(ROAD_FEATURES_COPY[lang].coverage, { known: num(Number((features.knownM / 1000).toFixed(1)), lang, 1), total: num(Number((features.totalM / 1000).toFixed(1)), lang, 1) }) }) : ''}</section>`

  const about = `<div class="about">${sourceCredit(page, c)}<p>${esc(c.race.measuredLine)}</p>${page.source?.kind === 'organiser-strava' ? '' : `<p>${esc(fill(c.race.sourceLine, { date: plainDate(page.announced, lang) }))}</p>`}<p>${esc(raceDisclaimer(page, lang))}</p></div>`

  const main = `${notPublished}<section aria-labelledby="h-climbs"><div class="sh"><h2 id="h-climbs">${esc(c.race.climbsHeading)}</h2>${sideNote}</div>
<ol class="climbs">${rows}</ol>${sidesNote}</section>
${finale}
<div class="endb"><div><p class="endl">${esc(c.race.endLine)}</p><p class="endh">${esc(c.race.endHint)}</p></div><div class="endc">${ctas('btn-o')}</div></div>
${about}`
  return { band: `${crumbs(page, lang)}\n${band}`, main }
}

/** The road features sub-page's path: /races/<slug>/road, /fr/courses/<slug>/route, /es/carreras/<slug>/carretera */
export const roadPath = (page: Pick<RacePageData, 'slug' | 'year' | 'current'>, lang: RaceLang) => `${pagePath(page, lang)}/${RACE_COPY[lang].roadSegment}`

/** "7.3%" / "7,3 %" (the side strings' own spacing per language) */
const pct = (n: number, lang: RaceLang) => `${num(n, lang, 1)}${lang === 'en' ? '' : '\u00a0'}%`

function colsPageParts(page: ColsPage, lang: RaceLang, today: string, curated: CuratedData): RaceMainParts {
  const c = RACE_COPY[lang]
  const byId = new Map(curated.cols.map((col) => [col.id, col]))
  const cards: string[] = []
  const alsoNamed: string[] = []
  const head = c.cols.sidesHeader.split(' · ')
  for (const col of page.cols) {
    const rec = col.colId ? byId.get(col.colId) : undefined
    if (col.colId && !rec) throw new Error(`races: ${page.slug} ${page.year}: unknown curated col "${col.colId}"`)
    const stages = col.stages.map((n) => fill(c.cols.stage, { n }))
    const sides = rec && !col.noSides ? curated.sides[rec.id] ?? [] : []
    if (!col.noSides && (!rec || !sides.length)) {
      // "Not in our listed cols yet": one muted line at the end, not a card each (Camille)
      alsoNamed.push(`${col.name} (${stages.join(', ')})`)
      continue
    }
    // An altitude only from our curated record; the stage is a neutral chip, not in the heading
    const heading = `${esc(col.name)}${rec?.ele != null ? ` · <span class="nw">${esc(num(rec.ele, lang))} m</span>` : ''}`
    const chips = stages.map((t) => `<span class="chip">${esc(t)}</span>`).join('')
    let body: string
    if (col.noSides) body = `<p class="muted">${esc(c.race.noSides[col.noSides])}</p>`
    else {
      // Max over 500 m only for a listed side of 500 m or more (binding rule), never "≈"
      const rows = sides.map((sd) => `<tr><td>${esc(sd.startName)}</td><td class="nw">${esc(num(sd.lengthKm, lang, 1))} km</td><td class="nw">${esc(pct(sd.avgPct, lang))}</td><td class="nw">${sd.lengthKm >= 0.5 ? esc(pct(sd.steepest500Pct, lang)) : ''}</td></tr>`).join('')
      body = `<table class="sidest"><thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table><p class="muted">${esc(c.cols.raceSide)}</p><a class="btn btn-card btn-col" href="${colLink(rec!.id)}" data-cta="col">${esc(c.cols.ctaCol)}</a>`
    }
    cards.push(`<li class="colc"><div class="colh"><h2>${heading}</h2><span class="chips">${chips}</span></div>${body}</li>`)
  }
  const stageCount = new Set(page.cols.flatMap((col) => col.stages)).size
  const figs = [
    fig(`<b>${page.cols.length}</b>`, c.cols.figNamed),
    fig(`<b>${colsWithSides(page, curated)}</b>`, c.cols.figWithSides),
    fig(`<b>${stageCount}</b>`, c.cols.figStages),
  ].join('')
  const band = `<div class="hero hero-cols"><div class="hl"><p class="date">${esc(dateLine(page, lang, today))}</p>
<h1>${esc(pageH1(page, lang))}</h1>
<p class="eye">${esc(fill(c.cols.lead, { date: plainDate(page.announced, lang) }))}</p>
<dl class="figs">${figs}</dl></div></div>`
  const main = `<ol class="cols">${cards.join('')}</ol>
${alsoNamed.length ? `<p class="muted small ncur">${esc(fill(c.cols.alsoNamed, { list: alsoNamed.join(' · ') }))}</p>` : ''}
<div class="about"><p>${esc(c.cols.receipt)}</p><p>${esc(fill(c.race.sourceLine, { date: plainDate(page.announced, lang) }))}</p><p>${esc(fill(c.race.disclaimer, { organiser: page.organiser }))}</p></div>`
  return { band: `${crumbs(page, lang)}\n${band}`, main }
}

const pathsOf = (page: RacePageData) => Object.fromEntries(RACE_LANGS.map((l) => [l, pagePath(page, l)])) as Record<RaceLang, string>
const hubPaths = () => Object.fromEntries(RACE_LANGS.map((l) => [l, hubPath(l)])) as Record<RaceLang, string>

export interface RenderContext {
  css: string
  curated: CuratedData
  opts: RaceBuildOptions
  /** Every page of the build (the hub link in the footer shows only when the hub is live) */
  pages: RacePageData[]
  /** Road features per line key ("il-lombardia-2026"): races/features/*.json (RF1). Absent: no section */
  roadFeatures?: Record<string, RoadFeatureSet>
}

/** The line key a page's road features are filed under */
export const lineKeyOf = (page: Pick<RacePageData, 'slug' | 'year'>) => `${page.slug}-${page.year}`

/** The glyphs a race page draws: the CTAs, the chevrons, the finish flag and the feature types it has */
const pageSprite = (features?: RoadFeatureSet) =>
  glyphSprite(new Set(['fit', 'play', 'chev', 'finish', ...(features ? features.features.map((f) => f.type) : [])]))

function bandPage(o: { head: string; lang: RaceLang; paths: Record<RaceLang, string>; sprite: string; band: string; main: string; hubLinked: boolean; cls: string }): string {
  return `${o.head}
<body class="${o.cls}">
${o.sprite}
<div class="band">
${bar(o.lang, o.paths, true)}
<div class="wrap">
${o.band}
</div>
</div>
<main class="wrap page">
${o.main}
</main>
${foot(o.lang, o.paths, o.hubLinked)}
</body>
</html>
`
}

/** The share card's path and alt text (the H1: name, year, towns) */
const ogImageOf = (page: RacePageData, lang: RaceLang) => ({ path: ogImagePath(page, lang), alt: pageH1(page, lang) })

export function renderRacePage(page: RacePageData, lang: RaceLang, ctx: RenderContext): string {
  const live = isLive(page, ctx.opts)
  const paths = pathsOf(page)
  const features = page.kind === 'race' ? ctx.roadFeatures?.[lineKeyOf(page)] : undefined
  const parts = page.kind === 'race' ? racePageParts(page, lang, ctx.opts.today, features) : colsPageParts(page, lang, ctx.opts.today, ctx.curated)
  return bandPage({
    head: head({ lang, title: pageTitle(page, lang), description: pageDescription(page, lang), paths, live, css: ctx.css, jsonLd: raceJsonLd(page, lang), ogImage: ogImageOf(page, lang) }),
    lang,
    paths,
    sprite: page.kind === 'race' ? pageSprite(features) : '',
    ...parts,
    hubLinked: isHubLive(ctx.pages, ctx.opts),
    cls: page.kind === 'race' ? 'rp' : 'cp',
  })
}

/**
 * The road features sub-page (council 23, RD1): the full list, km by km, that used to fill the
 * race page. Always noindex and out of the sitemap until RF2 (the planner's Route Check list)
 * takes it over; null when the line has no road features file
 */
export function renderRoadPage(page: RacePageData, lang: RaceLang, ctx: RenderContext): string | null {
  if (page.kind !== 'race') return null
  const features = ctx.roadFeatures?.[lineKeyOf(page)]
  if (!features) return null
  const r = ROAD_FEATURES_COPY[lang]
  const c = RACE_COPY[lang]
  const paths = Object.fromEntries(RACE_LANGS.map((l) => [l, roadPath(page, l)])) as Record<RaceLang, string>
  const title = fill(r.subTitle, { race: raceName(page, lang), year: page.year })
  const band = `${crumbs(page, lang, r.title)}
<div class="hero hero-sub"><div class="hl"><h1>${esc(title)}</h1><p class="eye">${esc(page.line.source === 'organiser' ? c.race.eyebrowOrganiser : c.race.eyebrowOurLine)}</p></div></div>`
  const main = `${renderRoadFeatures(page, features, raceKey(page), lang)}
<div class="about">${sourceCredit(page, c)}<p>${esc(raceDisclaimer(page, lang))}</p></div>`
  return bandPage({
    head: head({ lang, title: `${title} · RidePlanner`, description: pageDescription(page, lang), paths, live: false, css: ctx.css, jsonLd: [], ogImage: ogImageOf(page, lang) }),
    lang,
    paths,
    sprite: '',
    band,
    main,
    hubLinked: isHubLive(ctx.pages, ctx.opts),
    cls: 'sp',
  })
}

export function renderHub(lang: RaceLang, ctx: RenderContext): string {
  const c = RACE_COPY[lang]
  const live = isHubLive(ctx.pages, ctx.opts)
  const listed = hubPages(ctx.pages, ctx.opts)
  const today = ctx.opts.today
  // Next race first; past editions newest first
  const upcoming = listed.filter((p) => !isPast(p, today)).sort((a, b) => a.startDate.localeCompare(b.startDate))
  const past = listed.filter((p) => isPast(p, today)).sort((a, b) => b.startDate.localeCompare(a.startDate))
  const card = (p: RacePageData) =>
    `<li><a class="card" href="${pagePath(p, lang)}">${hubCardHtml(p, lang, ctx.curated)}${ctx.opts.preview && !isLive(p, ctx.opts) ? ' <span class="unpub">(not published)</span>' : ''}</a></li>`
  const group = (title: string, list: RacePageData[]) => (list.length ? `<section><h2>${esc(title)}</h2><ul class="cards">${list.map(card).join('')}</ul></section>` : '')
  const paths = hubPaths()
  return `${head({ lang, title: c.hub.title, description: c.hub.lead, paths, live, css: ctx.css, jsonLd: [] })}
<body>
${bar(lang, paths)}
<main class="wrap page">
<h1>${esc(c.hub.h1)}</h1>
<p class="lead">${esc(c.hub.lead)}</p>
${group(c.hub.upcoming, upcoming)}${group(c.hub.past, past)}
</main>
${foot(lang, paths, live)}
</body>
</html>
`
}

/** The race pages add the grade ramp, mountain brown, sunken surface, ink and paper to /about's tokens */
const RACE_TOKENS = new RegExp(`${ABOUT_TOKENS.source.slice(0, -1)}|--color-(grade-[a-z]+|mountain|bg-sunken|ink|paper)$`)

/**
 * The band is ink in both themes: it reads the dark theme's values of the grade ramp, mountain
 * brown and surfaces, as `--b-*` (from the same html.dark block)
 */
export function bandTokens(indexCss: string): string {
  const m = indexCss.match(/html\.dark\s*\{([\s\S]*?)\n\s*\}/)
  if (!m) throw new Error('races: html.dark block not found in src/index.css')
  const want = /^--color-(grade-[a-z]+|mountain|bg-card|border|border-strong|text-main|text-muted)$/
  const decls = m[1].replace(/\/\*[\s\S]*?\*\//g, '').split(';').map((d) => d.trim()).filter((d) => want.test(d.split(':')[0].trim()))
  if (!decls.some((d) => d.startsWith('--color-grade-steep'))) throw new Error('races: dark grade ramp missing in src/index.css')
  return `:root{${decls.map((d) => d.replace(/^--color-/, '--b-').replace(/\s*:\s*/, ':')).join(';')}}`
}

export const raceCss = (indexCss: string, pageCss: string) => tokensFromIndexCss(indexCss, RACE_TOKENS) + bandTokens(indexCss) + minifyCss(pageCss)

/** Every file of the race pages: dist path -> HTML */
export function renderAllRacePages(ctx: RenderContext): Record<string, string> {
  checkPages(ctx.pages)
  const out: Record<string, string> = {}
  for (const lang of RACE_LANGS) {
    out[fileOf(hubPath(lang))] = renderHub(lang, ctx)
    for (const page of ctx.pages) {
      out[fileOf(pagePath(page, lang))] = renderRacePage(page, lang, ctx)
      const road = renderRoadPage(page, lang, ctx)
      if (road) out[fileOf(roadPath(page, lang))] = road
    }
  }
  return out
}

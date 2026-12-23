import { ROAD_FEATURES_COPY, fill, type RoadFeaturesCopy } from './copy'
import type { RaceLang, RaceLinePage } from './schema'
import { BEND_LIST_MIN_DEG, BEND_MIN_DEG, DESCENT_BEND_LIST_MIN_DEG, listedFeatures, type RoadFeature, type RoadFeatureSet, type RoadSide } from '../src/lib/road-features'

/**
 * The race page's road features section (council 22, RF1): one list in km order, every row a
 * km line, a neutral glyph, the facts and the source, with the honest states inline (coverage
 * header, "Not mapped here", "No features mapped", sparse line) and the always-on "Not in the
 * map data" footer. Summit last-km and finish run-in blocks sit at their km. Static HTML, no
 * script, except the `?ff=roadphotos` switch when the build looked photos up. Pure.
 *
 * Binding: no danger word, no score, no ranking, no risk colour, no warning glyph. Every type
 * has the same weight; the order is km only.
 */

const LOCALE: Record<RaceLang, string> = { en: 'en-GB', fr: 'fr-FR', es: 'es-ES' }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const num = (n: number, lang: RaceLang, digits = 0) =>
  new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n)

/** "Mar 2024" / "mars 2024" / "mar 2024" from YYYY-MM */
export function monthYear(ym: string, lang: RaceLang): string {
  return new Intl.DateTimeFormat(LOCALE[lang], { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${ym}-15T12:00:00Z`))
}

const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const
export const compassDir = (deg: number) => DIRS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]

/** km with one decimal, rounded exactly like the Check card ((m / 1000).toFixed(1)), then localised */
const kmText = (m: number, lang: RaceLang) => num(Number((m / 1000).toFixed(1)), lang, 1)

/** "km 182.4 · 7.6 km to go", metres under 1 km to go */
export function kmLine(atM: number, totalM: number, lang: RaceLang): string {
  const c = ROAD_FEATURES_COPY[lang]
  const left = Math.max(0, totalM - atM)
  if (left < 1000) return fill(c.mToGo, { km: kmText(atM, lang), m: num(Math.round(left / 10) * 10, lang) })
  return fill(c.kmToGo, { km: kmText(atM, lang), toGo: kmText(left, lang) })
}

function sideText(s: RoadSide, c: RoadFeaturesCopy, lang: RaceLang, withWidth: boolean): string {
  // Lanes only when mapped (Camille, RD1 check): "primary → unclassified", never "lanes unknown"
  const parts = [c.class[s.cls], ...(s.lanes === null ? [] : [s.lanes === 1 ? c.lanesOne : fill(c.lanes, { n: s.lanes })])]
  // Width only where it is mapped (Camille 2026-10-03): the section says once that it rarely is
  if (withWidth && s.width !== null) parts.push(fill(c.width, { w: num(s.width, lang, 1) }))
  return parts.join(', ')
}

/** The measured facts of a row (unknown fields say so in place) */
export function factText(f: RoadFeature, lang: RaceLang): string {
  const c = ROAD_FEATURES_COPY[lang]
  const x = f.facts
  switch (x.type) {
    case 'island':
    case 'refuge':
    case 'chicane':
    case 'miniRoundabout':
      return ''
    case 'bump':
      return x.n > 1 ? fill(c.bumpsFact, { n: x.n, m: num(x.overM, lang) }) : ''
    case 'roundabout':
      return fill(c.roundaboutFact, { n: x.exit ?? '?', d: x.diameterM === null ? '?' : num(x.diameterM, lang) })
    case 'roadChange':
      return fill(c.change, { from: sideText(x.from, c, lang, false), to: sideText(x.to, c, lang, true) })
    case 'bend':
      return fill(x.dir === 'left' ? c.bendLeft : c.bendRight, { angle: x.angle, r: num(x.radiusM, lang) })
    case 'bendAfterDescent':
      return `${fill(x.dir === 'left' ? c.bendLeft : c.bendRight, { angle: x.angle, r: num(x.radiusM, lang) })} · ${fill(c.afterDescent, { len: num(x.descentKm, lang, 1), grade: num(x.gradePct, lang, 1) })}`
    case 'levelCrossing':
      return [x.barrier === null ? c.barrierUnknown : x.barrier ? c.barrierYes : c.barrierNo, ...(x.tram ? [c.tram] : []), ...(x.tracks && x.tracks > 1 ? [fill(c.tracks, { n: x.tracks })] : [])].join(' · ')
    case 'tunnel':
    case 'bridge':
      return `${fill(c.length, { m: num(x.lengthM, lang) })} · ${x.lit === null ? c.litUnknown : x.lit ? c.lit : c.unlit}`
    case 'surfaceChange':
      return fill(c.change, { from: c.surface[x.from], to: c.surface[x.to] })
  }
}

/** The row's source line: OSM tag + edit month, or our line (+ DEM) */
export function sourceText(f: RoadFeature, lang: RaceLang): string {
  const c = ROAD_FEATURES_COPY[lang]
  const s = f.source
  if (s.kind === 'osm') return fill(c.srcOsm, { tag: s.tag, date: s.edited ? monthYear(s.edited, lang) : '?' })
  if (s.kind === 'line') return fill(c.srcLine, { m: s.stepM })
  return fill(c.srcLineDem, { dem: s.dem })
}

/** Google Maps' public Street View URL at the approach viewpoint (no key, nothing stored) */
export const streetViewUrl = (v: RoadFeature['view']) =>
  `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${v.lat},${v.lng}&heading=${v.heading}`

export const mapillaryUrl = (id: string) => `https://www.mapillary.com/app/?pKey=${encodeURIComponent(id)}&focus=photo`

const CC_BY_SA = 'https://creativecommons.org/licenses/by-sa/4.0/'

// Lucide-style glyphs (24 px grid, stroke 2), one neutral tile each: never a warning shape
const GLYPH_PATHS: Record<RoadFeature['type'] | 'camOff' | 'finish' | 'chev' | 'fit' | 'play', string> = {
  island: '<path d="M12 3 21 12 12 21 3 12Z"/>',
  refuge: '<path d="M12 3 21 12 12 21 3 12Z"/><path d="M8 12h8"/>',
  roundabout: '<circle cx="12" cy="12" r="5"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
  miniRoundabout: '<circle cx="12" cy="12" r="3"/><path d="M12 4v5M12 15v5M4 12h5M15 12h5"/>',
  roadChange: '<path d="M6 21V11l6-8 6 8v10"/><path d="M12 21v-6"/>',
  bend: '<path d="M5 21v-6a8 8 0 0 1 8-8h0a6 6 0 0 0 6-6"/>',
  bendAfterDescent: '<path d="M3 3l6 6"/><path d="M9 9v4a7 7 0 0 0 7 7h5"/>',
  bump: '<path d="M2 18h3c2 0 3-6 7-6s5 6 7 6h3"/>',
  chicane: '<path d="M7 3v5l10 8v5"/><path d="M17 3v5"/><path d="M7 16v5"/>',
  levelCrossing: '<path d="M4 4l16 16M20 4 4 20"/><path d="M2 12h20"/>',
  tunnel: '<path d="M3 21V12a9 9 0 0 1 18 0v9"/><path d="M8 21v-8a4 4 0 0 1 8 0v8"/>',
  bridge: '<path d="M2 9h20"/><path d="M4 9v10M20 9v10"/><path d="M4 19c2-5 14-5 16 0"/>',
  surfaceChange: '<path d="M3 20h18"/><path d="M5 16h2M10 16h2M15 16h2M7 12h2M12 12h2"/>',
  finish: '<path d="M4 22V4"/><path d="M4 4h14l-3 4 3 4H4"/>',
  chev: '<path d="m9 6 6 6-6 6"/>',
  fit: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
  play: '<path d="M7 4v16l13-8z"/>',
  camOff: '<path d="m2 2 20 20"/><path d="M7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14"/><path d="M9.5 4h5L17 7h3a2 2 0 0 1 2 2v8"/>',
}

export function glyphSprite(types: Set<string>): string {
  const symbols = Object.entries(GLYPH_PATHS)
    .filter(([t]) => types.has(t))
    .map(([t, d]) => `<symbol id="rf-${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</symbol>`)
    .join('')
  return `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${symbols}</svg>`
}

// An svg <use> with no title says nothing to a screen reader: no aria-hidden needed (bytes)
export const glyph = (t: string) => `<span class="rg"><svg><use href="#rf-${t}"/></svg></span>`

/** Heading disc: the camera's arrow (white) against our travel tick (magenta, up) */
function headingDisc(compass: number, travel: number): string {
  const rot = Math.round(((compass - travel) % 360 + 360) % 360)
  return `<svg class="hd" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="15"/><path class="ht" d="M16 2v5"/><path class="ha" transform="rotate(${rot} 16 16)" d="M16 7l5 12-5-3-5 3z"/></svg>`
}

function photoHtml(f: RoadFeature, lang: RaceLang): string {
  const c = ROAD_FEATURES_COPY[lang]
  if (f.photo === undefined) return ''
  if (f.photo === null) return `<div class="ph none">${glyph('camOff')}<span>${esc(c.noPhoto)}</span></div>`
  const p = f.photo
  const dir = c.dir[compassDir(p.compass)]
  const date = monthYear(p.taken, lang)
  const year = p.taken.slice(0, 4)
  const taken = esc(fill(c.photoTaken, { date })).replace(year, `<b>${year}</b>`)
  return `<div class="ph"><a class="pl2" href="${esc(mapillaryUrl(p.id))}" rel="nofollow noopener" aria-label="${esc(fill(c.photoAlt, { m: num(p.beforeM, lang), dir, date }))}">${headingDisc(p.compass, f.heading)}<span>${esc(fill(c.photoBefore, { m: num(p.beforeM, lang), dir }))}</span></a><span>${taken}</span><span>${esc(fill(c.photoSource, { provider: 'Mapillary', author: p.author }))} · <a href="${CC_BY_SA}" rel="license noopener">CC BY-SA 4.0</a></span></div>`
}

const plannerUrl = (key: string, atM: number) => `/?race=${key}&km=${(atM / 1000).toFixed(1)}`

function rowHtml(f: RoadFeature, n: number, set: RoadFeatureSet, raceKey: string, lang: RaceLang): string {
  const c = ROAD_FEATURES_COPY[lang]
  const fact = factText(f, lang)
  const src = sourceText(f, lang)
  const km = kmText(f.atM, lang)
  return `<li class="rf" id="rf-${n}"><span class="rn" aria-hidden="true">${n}</span><div class="rb"><p class="rk">${esc(kmLine(f.atM, set.totalM, lang))}</p><h3>${glyph(f.type)}${esc(c.type[f.type])}</h3>${fact ? `<p class="rx">${esc(fact)}</p>` : ''}<p class="rs" data-source="${f.source.kind}">${esc(src)}</p><p class="ra"><a href="${esc(plannerUrl(raceKey, f.atM))}">${esc(fill(c.openInPlanner, { km }))}</a><a href="${esc(streetViewUrl(f.view))}" rel="nofollow">${esc(c.streetView)}</a></p></div>${photoHtml(f, lang)}</li>`
}

const noteLi = (cls: string, text: string, m: number) => `<li class="${cls}" data-m="${Math.round(m)}">${esc(text)}</li>`

/** Feature numbers in km order (1-based), shared by the list and the dots */
export const numbered = (set: RoadFeatureSet) => listedFeatures(set).map((f, i) => ({ f, n: i + 1 }))

export function renderRoadFeatures(page: RaceLinePage, set: RoadFeatureSet, raceKey: string, lang: RaceLang): string {
  const c = ROAD_FEATURES_COPY[lang]
  const items: { m: number; order: number; html: string }[] = []
  const listed = numbered(set)
  const total = set.totalM
  for (const g of set.gaps) items.push({ m: g.fromM, order: 0, html: noteLi('rnote', fill(c.notMapped, { from: kmText(g.fromM, lang), to: kmText(g.toM, lang) }), g.fromM) })
  for (const e of set.empty) items.push({ m: e.fromM, order: 0, html: noteLi('rnote', fill(c.noneMapped, { from: kmText(e.fromM, lang), to: kmText(e.toM, lang) }), e.fromM) })
  for (const s of set.sparse) items.push({ m: s.fromM, order: 0, html: noteLi('rnote', `${c.sparse}: km ${kmText(s.fromM, lang)}–${kmText(s.toM, lang)}`, s.fromM) })
  // Summit last-km blocks; the gradient only for a listed side (else "where, not their gradient")
  for (const s of set.summits) {
    const climb = page.line.climbs.find((cl) => cl.name === s.name && Math.abs(cl.km * 1000 - s.atM) < 100)
    const facts = climb?.side.kind === 'listed' && s.avgPct !== undefined && s.max500Pct !== undefined
      ? `<p class="bf">${esc(fill(c.summitFacts, { g: num(s.avgPct, lang, 1), max: num(s.max500Pct, lang, 1) }))}</p>`
      : ''
    items.push({ m: Math.max(0, s.atM - 1000), order: 1, html: `<li class="blk" data-m="${Math.max(0, s.atM - 1000)}"><h3>${esc(fill(c.summitTitle, { col: s.name, elev: num(s.eleM, lang) }))}</h3>${facts}</li>` })
    items.push({ m: s.atM, order: 3, html: noteLi('div', c.summit, s.atM) })
  }
  // Finish run-in
  const fin = Math.max(0, total - 3000)
  const finishFacts = fill(c.finishFacts, { g: num(set.finish.avgPct, lang, 1), g1: num(set.finish.lastKmPct, lang, 1), n: set.finish.turns })
  const width = set.finish.widthM === null ? c.widthAtLineUnknown : fill(c.widthAtLine, { w: num(set.finish.widthM, lang, 1) })
  items.push({ m: fin, order: 1, html: `<li class="blk fin" data-m="${fin}"><h3>${esc(c.finishTitle)}</h3><p class="bf">${esc(finishFacts)}</p><p class="bf">${esc(width)}</p></li>` })
  items.push({ m: Math.max(0, total - 1000), order: 3, html: noteLi('div', c.flammeRouge, total - 1000) })
  items.push({ m: total, order: 4, html: noteLi('div', c.finishLine, total) })
  for (const { f, n } of listed) items.push({ m: f.atM, order: 2, html: rowHtml(f, n, set, raceKey, lang) })
  items.sort((a, b) => a.m - b.m || a.order - b.order)

  const looked = set.photos.looked && set.features.some((f) => f.photo !== undefined)
  const types = new Set<string>(set.features.map((f) => f.type))
  if (looked) types.add('camOff')

  const header = `${fill(c.coverage, { known: kmText(set.knownM, lang), total: kmText(total, lang) })} · ${fill(c.countMapped, { n: listed.length })}`
  // Photos wait behind ?ff=roadphotos until the founder's token gate (council 22): CSS-only toggle
  const ff = looked ? '<script>if(/[?&]ff=[^&]*roadphotos/.test(location.search))document.documentElement.classList.add(\'rph\')</script>' : ''
  return `<section class="rfs" id="road-features">${glyphSprite(types)}${ff}<h2>${esc(c.title)}</h2>
<p class="rcov">${esc(header)}</p>
<p class="muted small">${esc(fill(c.bendsNote, { bend: BEND_LIST_MIN_DEG, descent: DESCENT_BEND_LIST_MIN_DEG, min: BEND_MIN_DEG }))}</p>${listed.some(({ f }) => f.facts.type === 'roadChange' && f.facts.to.width === null) ? `\n<p class="muted small">${esc(c.widthNote)}</p>` : ''}
<ol class="rfl">${items.map((i) => i.html).join('')}</ol>
<p class="muted small rnid">${esc(c.notInData)}</p></section>`
}

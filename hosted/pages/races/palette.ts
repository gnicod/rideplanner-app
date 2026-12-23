import { RACE_COPY, ROAD_FEATURES_COPY, fill } from './copy'
import { esc, num } from './race-graphics'
import { factText, glyph, kmLine, numbered } from './road-features-section'
import type { RaceLang, RaceLinePage, RaceStretch } from './schema'
import type { RoadFeature, RoadFeatureSet } from '../src/lib/road-features'

/**
 * "On the road in the final 20 km" (council 23, RD1; Camille's palette, Marc's rulings): every
 * listed road feature (listedFeatures, the one list rule) in the final 20 km, grouped by the
 * builder's stretches (line.final20Stretches), in km order. No ranking, no score, no colour.
 *
 * Every listed point is counted exactly once (src/lib/race-redesign.test.ts), but not every
 * point gets a line:
 * - a descent card leads with the after-descent line, then the bends line;
 * - an "up" card has no bends line: its bends go into the muted "{n} more mapped points in
 *   this stretch, km by km" link to the sub-page at that km;
 * - roundabouts are a count only (their km are on the sub-page);
 * - a road change, surface change, tunnel, bridge or level crossing gets one line each;
 * - anything else (islands, refuges, bumps, chicanes) goes into the "more" count.
 */

export interface PaletteLine {
  glyph: string
  /** Escaped HTML: the lead in <b> */
  html: string
}

export interface PaletteCard {
  stretch: RaceStretch
  /** Every listed point in the stretch */
  points: RoadFeature[]
  /** Points a fact line counts (bends line, roundabout count, one-per-point lines) */
  lined: RoadFeature[]
  /** Points only the "more" link counts */
  more: RoadFeature[]
  lines: PaletteLine[]
}

const BENDS = new Set(['bend', 'bendAfterDescent'])
const ROUNDABOUTS = new Set(['roundabout', 'miniRoundabout'])
const ONE_LINE = new Set(['roadChange', 'surfaceChange', 'tunnel', 'bridge', 'levelCrossing'])

const kmText = (m: number, lang: RaceLang) => num(Number((m / 1000).toFixed(1)), lang, 1)

/** The listed points of the final 20 km, each in exactly one stretch (throws if one falls outside) */
export function stretchPoints(stretches: readonly RaceStretch[], set: RoadFeatureSet): RoadFeature[][] {
  const out = stretches.map(() => [] as RoadFeature[])
  if (!stretches.length) return out
  const from = stretches[0].fromM
  const last = stretches.length - 1
  for (const f of numbered(set).map((x) => x.f)) {
    if (f.atM < from) continue
    const i = stretches.findIndex((s, k) => f.atM >= s.fromM && (f.atM < s.toM || (k === last && f.atM <= s.toM)))
    if (i < 0) throw new Error(`races: road feature at ${f.atM} m falls in no finale stretch`)
    out[i].push(f)
  }
  return out
}

export function paletteCards(page: RaceLinePage, set: RoadFeatureSet, lang: RaceLang): PaletteCard[] {
  const c = ROAD_FEATURES_COPY[lang]
  const stretches = page.line.final20Stretches
  const groups = stretchPoints(stretches, set)
  return stretches.map((s, i) => {
    const points = groups[i]
    const lines: PaletteLine[] = []
    const lined: RoadFeature[] = []
    const bends = points.filter((f) => BENDS.has(f.type))
    const after = points.filter((f) => f.facts.type === 'bendAfterDescent')
    const line = (g: string, lead: string, rest = '') => ({ glyph: g, html: `<b>${esc(lead)}</b>${rest ? ` · ${esc(rest)}` : ''}` })

    if (s.kind === 'last3') {
      const fin = set.finish
      lines.push(line('finish', fill(c.finishFacts, { g: num(fin.avgPct, lang, 1), g1: num(fin.lastKmPct, lang, 1), n: fin.turns }), fin.widthM === null ? c.widthAtLineUnknown : fill(c.widthAtLine, { w: num(fin.widthM, lang, 1) })))
    }
    const afterLine = () => {
      if (!after.length) return
      const longest = after.reduce((a, b) => ((b.facts.type === 'bendAfterDescent' && a.facts.type === 'bendAfterDescent' && b.facts.descentKm > a.facts.descentKm) ? b : a))
      if (longest.facts.type !== 'bendAfterDescent') return
      lines.push({ glyph: 'bendAfterDescent', html: esc(fill(c.afterDescentSum, { n: after.length, len: num(longest.facts.descentKm, lang, 1), grade: num(longest.facts.gradePct, lang, 1) })) })
    }
    const bendsLine = () => {
      if (!bends.length) return
      const angle = (f: RoadFeature) => (f.facts.type === 'bend' || f.facts.type === 'bendAfterDescent' ? f.facts.angle : 0)
      const radius = (f: RoadFeature) => (f.facts.type === 'bend' || f.facts.type === 'bendAfterDescent' ? f.facts.radiusM : Infinity)
      const sharp = Math.max(...bends.map(angle))
      const tight = Math.min(...bends.map(radius))
      const text = bends.length === 1 ? fill(c.bendSum1, { angle: sharp, r: num(tight, lang) }) : fill(c.bendsSum, { n: bends.length, angle: sharp, r: num(tight, lang) })
      const [lead, ...rest] = text.split(' · ')
      lines.push(line('bend', lead, rest.join(' · ')))
      lined.push(...bends)
    }
    if (s.kind !== 'up') {
      // A descent card leads with what came before its bends (Marc, ruled by the CEO)
      if (s.kind === 'down') { afterLine(); bendsLine() } else { bendsLine(); afterLine() }
    }
    const rb = points.filter((f) => ROUNDABOUTS.has(f.type))
    if (rb.length) {
      lines.push(line('roundabout', rb.length === 1 ? c.roundaboutSum1 : fill(c.roundaboutsSum, { n: rb.length })))
      lined.push(...rb)
    }
    for (const f of points.filter((p) => ONE_LINE.has(p.type))) {
      const fact = factText(f, lang)
      lines.push(line(f.type, c.type[f.type], [`km ${kmText(f.atM, lang)}`, fact].filter(Boolean).join(' · ')))
      lined.push(f)
    }
    for (const g of set.gaps) {
      if (g.toM > s.fromM && g.fromM < s.toM) lines.push({ glyph: '', html: esc(fill(c.notMapped, { from: kmText(Math.max(g.fromM, s.fromM), lang), to: kmText(Math.min(g.toM, s.toM), lang) })) })
    }
    if (s.kind === 'last3') {
      const lastBend = [...bends].reverse()[0]
      if (lastBend) lines.push(line('bend', c.lastBend, `${factText(lastBend, lang).split(' · ')[0]} · ${kmLine(lastBend.atM, set.totalM, lang)}`))
    }
    const more = points.filter((f) => !lined.includes(f))
    return { stretch: s, points, lined, more, lines }
  })
}

/** A card's title: the climb, the town, or (unnamed) its km span */
export function stretchTitle(page: RaceLinePage, s: RaceStretch, lang: RaceLang): { title: string; second: boolean } | null {
  const c = ROAD_FEATURES_COPY[lang]
  const climbs = page.line.climbs
  const cl = s.climb !== undefined ? climbs[s.climb] : undefined
  const second = !!cl && climbs.slice(0, s.climb).some((o) => o.name === cl.name)
  if (s.kind === 'last3') return { title: c.stretchLast3, second: false }
  if (s.kind === 'up' && cl) return { title: fill(c.stretchUp, { climb: cl.name }), second }
  if (s.kind === 'down' && cl) return { title: fill(c.stretchDown, { climb: cl.name }), second }
  if (s.kind === 'down' && s.town) return { title: fill(c.stretchDownTo, { town: s.town }), second: false }
  if (s.town) return { title: fill(c.stretchThrough, { town: s.town }), second: false }
  return null
}

export function stretchMeta(s: RaceStretch, lang: RaceLang): string {
  const c = ROAD_FEATURES_COPY[lang]
  const vars = { from: kmText(s.fromM, lang), to: kmText(s.toM, lang), len: num((s.toM - s.fromM) / 1000, lang, 1) }
  if (s.kind === 'up') return fill(c.stretchMetaUp, { ...vars, gain: num(s.gain, lang) })
  if (s.kind === 'down') return fill(c.stretchMetaDown, { ...vars, loss: num(s.loss, lang) })
  return fill(c.stretchMeta, vars)
}

/** Figures stay whole at 360 px: "D+ 312 m", "D− 401 m", "≈20 m", "3.0 km" in no-wrap spans (escaped HTML in, HTML out) */
export const nowrapFigures = (html: string) =>
  html.replace(/(D[+\u2212] [\d.,\u202f\u00a0]+ m|≈[\d.,\u202f\u00a0]+ m|[\d.,]+ km\b|\d+°)/g, '<span class="nw">$1</span>')

export interface PaletteOpts {
  raceKey: string
  roadPath: string
  toGoHtml: (m: number) => string
  coverage: string
}

export function renderPalette(page: RaceLinePage, set: RoadFeatureSet, lang: RaceLang, o: PaletteOpts): string {
  const c = ROAD_FEATURES_COPY[lang]
  const cards = paletteCards(page, set, lang)
  const listed = numbered(set)
  const nOf = new Map(listed.map(({ f, n }) => [f, n]))
  const html = cards.map((card) => {
    const s = card.stretch
    const t = stretchTitle(page, s, lang)
    const meta = stretchMeta(s, lang)
    const title = t ? `${esc(t.title)}${t.second ? ` <span class="sec">${esc(RACE_COPY[lang].race.secondPass)}</span>` : ''}` : nowrapFigures(esc(meta))
    const head = `<a class="sth" href="/?race=${o.raceKey}&amp;km=${(s.fromM / 1000).toFixed(1)}"><span class="stk">${o.toGoHtml(set.totalM - s.fromM)}</span><span class="stt"><span class="h4">${title}</span>${t ? `<span class="stm">${nowrapFigures(esc(meta))}</span>` : ''}</span><svg class="chv" aria-hidden="true"><use href="#rf-chev"/></svg></a>`
    const lines = card.lines.map((l) => `<li>${l.glyph ? glyph(l.glyph) : '<span class="rg"></span>'}<span>${nowrapFigures(l.html)}</span></li>`).join('')
    const firstMore = card.more[0]
    const more = card.more.length ? `<a class="mr" href="${o.roadPath}#rf-${nOf.get(firstMore)}">${esc(fill(c.moreInStretch, { n: card.more.length }))}</a>` : ''
    return `<li class="st" data-kind="${s.kind}" data-points="${card.points.length}">${head}${lines || more ? `<div class="sf">${lines ? `<ul>${lines}</ul>` : ''}${more}</div>` : ''}</li>`
  }).join('')
  return `<div class="road" id="road"><h3>${esc(c.paletteTitle)}</h3><p class="note">${esc(fill(c.paletteNote, { coverage: o.coverage }))}</p>
<ol class="sts">${html}</ol>
<div class="rfoot"><p>${esc(c.notInData)}</p><a class="more" href="${o.roadPath}">${esc(fill(c.seeAll, { n: listed.length }))}<svg aria-hidden="true"><use href="#rf-chev"/></svg></a></div></div>`
}

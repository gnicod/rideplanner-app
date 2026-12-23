import { RACE_COPY } from './copy'
import { gradeIndex } from './race-graphics'
import { colsWithSides, dateLine, eventName, lastSummitToGo, num, ogImagePath, pageH1 } from './render'
import type { CuratedData, RaceLang, RaceLinePage, RacePageData } from './schema'

/**
 * The per-race share card (council 23, RD2): a 1200x630 Open Graph image per race page and
 * language, drawn as SVG here and rasterised at build (races/og-render.ts). The ink band of the
 * page: date, name, towns, whose line it is, our figures (the page's own, same rounding) and the
 * profile in the app's grade colours, with the RidePlanner mark. No organiser figure, no race
 * logo, no photo. Pure: text widths come from `measure`, so the layout is testable and the
 * output depends on the data and the fonts only.
 */

export const OG_W = 1200
export const OG_H = 630

/** PNG budget per card (spec: under 150 KB, outside the HTML budget) */
export const OG_PNG_BUDGET = 150 * 1024

export type OgFamily = 'display' | 'sans'

export interface OgFont {
  family: OgFamily
  weight: number
  size: number
}

/** Ink width of `text` in px at `font` (races/og-render.ts measures with the real fonts) */
export type Measure = (text: string, font: OgFont) => number

/**
 * Family names as the TTFs in races/og-fonts declare them (name ID 1): the static instances name
 * their semibold face as its own family, so a weight picks its family here
 */
export function ogFamilyName(font: Pick<OgFont, 'family' | 'weight'>): string {
  if (font.family === 'display') return font.weight >= 700 ? 'Barlow Condensed' : 'Barlow Condensed SemiBold'
  return font.weight >= 600 ? 'Geist SemiBold' : 'Geist'
}

/**
 * The fonts' Latin subsets have no narrow no-break space (fr/es thousands and "7,3 %"): a plain
 * no-break space stands in for it. The arrow is not in Barlow either: it is drawn in Geist
 */
export const ogText = (s: string) => s.replace(/\u202f/g, '\u00a0')

/** The band's colours, from src/index.css: ink, and the dark theme's ramp and neutrals */
export interface OgColors {
  ink: string
  card: string
  border: string
  text: string
  muted: string
  mountain: string
  /** g0..g5: down, flat, easy, moderate, hard, steep */
  grades: string[]
}

const GRADE_NAMES = ['down', 'flat', 'easy', 'moderate', 'hard', 'steep']

/** The card's colours from src/index.css (the band reads the dark theme, like page.css) */
export function ogColors(indexCss: string): OgColors {
  const decls = (body: string) => Object.fromEntries(body.replace(/\/\*[\s\S]*?\*\//g, '').split(';').map((d) => d.trim()).filter((d) => d.startsWith('--')).map((d) => {
    const i = d.indexOf(':')
    return [d.slice(0, i).trim(), d.slice(i + 1).trim()]
  }))
  const dark = indexCss.match(/html\.dark\s*\{([\s\S]*?)\n\s*\}/)
  const root = indexCss.match(/@theme\s*\{([\s\S]*?)\n\}/) ?? indexCss.match(/:root\s*\{([\s\S]*?)\n\}/)
  if (!dark || !root) throw new Error('races og: token blocks not found in src/index.css')
  const d = decls(dark[1])
  const r = decls(root[1])
  const pick = (map: Record<string, string>, name: string) => {
    const v = map[`--color-${name}`]
    if (!v) throw new Error(`races og: --color-${name} missing in src/index.css`)
    return v
  }
  return {
    ink: pick(r, 'ink'),
    card: pick(d, 'bg-card'),
    border: pick(d, 'border'),
    text: pick(d, 'text-main'),
    muted: pick(d, 'text-muted'),
    mountain: pick(d, 'mountain'),
    grades: GRADE_NAMES.map((g) => pick(d, `grade-${g}`)),
  }
}

/** dist file of a card */
export const ogImageFile = (page: Pick<RacePageData, 'slug' | 'year'>, lang: RaceLang) => ogImagePath(page, lang).slice(1)

/** One figure as the page prints it: small text before, the big value, small text after, label */
export interface OgFigure {
  pre?: string
  value: string
  post?: string
  label: string
}

/** The band's figures, the page's own (render.ts racePageParts / colsPageParts), same rounding */
export function ogFigures(page: RacePageData, lang: RaceLang, curated: CuratedData): OgFigure[] {
  const c = RACE_COPY[lang]
  if (page.kind === 'cols') {
    return [
      { value: String(page.cols.length), label: c.cols.figNamed },
      { value: String(colsWithSides(page, curated)), label: c.cols.figWithSides },
      { value: String(new Set(page.cols.flatMap((col) => col.stages)).size), label: c.cols.figStages },
    ]
  }
  const l = page.line
  const figs: OgFigure[] = [
    { value: num(l.km, lang, 1), post: 'km', label: c.race.figDistance },
    { value: num(l.gain, lang), post: 'm', label: c.race.figClimbing },
    { value: String(l.climbs.length), label: c.race.figClimbs },
  ]
  const toGo = lastSummitToGo(l)
  if (toGo !== null) {
    const [pre, post] = c.race.toGo.split('{km}')
    figs.push({ ...(pre.trim() ? { pre: pre.trim() } : {}), value: num(toGo, lang, 1), ...(post.trim() ? { post: post.trim() } : {}), label: c.race.figLastSummit })
  }
  return figs
}

const esc = (s: string) => ogText(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const fontAttrs = (font: OgFont) => `font-family="${ogFamilyName(font)}" font-weight="${font.weight}" font-size="${font.size}"`

const f1 = (n: number) => (Math.round(n * 10) / 10).toString()

function text(x: number, y: number, s: string, font: OgFont, fill: string, anchor: 'start' | 'middle' | 'end' = 'start'): string {
  return `<text x="${f1(x)}" y="${f1(y)}" ${fontAttrs(font)} fill="${fill}"${anchor === 'start' ? '' : ` text-anchor="${anchor}"`}>${esc(s)}</text>`
}

/**
 * The largest size from `max` down to `min` at which `s` fits `width` on one line; below that,
 * two lines split at the most even word break (null when even that doesn't fit at `min`)
 */
export function fitTitle(s: string, width: number, measure: Measure, max: number, min: number, weight = 700): { size: number; lines: string[] } {
  for (let size = max; size >= min; size -= 2) if (measure(s, { family: 'display', weight, size }) <= width) return { size, lines: [s] }
  const words = s.split(' ')
  const splits = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')])
  for (let size = max; size >= min; size -= 2) {
    const fits = splits
      .map((pair) => ({ pair, w: pair.map((t) => measure(t, { family: 'display', weight, size })) }))
      .filter(({ w }) => Math.max(...w) <= width)
      .sort((a, b) => Math.abs(a.w[0] - a.w[1]) - Math.abs(b.w[0] - b.w[1]))
    if (fits.length) return { size, lines: fits[0].pair }
  }
  return { size: min, lines: [s] }
}

/** The figures row: columns split by hairlines, shrunk together if the row is too wide */
function figuresRow(figs: OgFigure[], x0: number, baseline: number, width: number, measure: Measure, col: OgColors): string {
  const PAD = 30
  for (let big = 60; big >= 40; big -= 4) {
    const small = Math.round(big * 0.45)
    const fBig: OgFont = { family: 'display', weight: 600, size: big }
    const fSmall: OgFont = { family: 'display', weight: 600, size: small }
    const fLabel: OgFont = { family: 'sans', weight: 400, size: 20 }
    const gap = 6
    const cols = figs.map((f) => {
      const parts: { s: string; font: OgFont; fill: string; w: number }[] = []
      if (f.pre) parts.push({ s: f.pre, font: fSmall, fill: col.muted, w: measure(f.pre, fSmall) })
      parts.push({ s: f.value, font: fBig, fill: col.text, w: measure(f.value, fBig) })
      if (f.post) parts.push({ s: f.post, font: fSmall, fill: col.muted, w: measure(f.post, fSmall) })
      const valueW = parts.reduce((s, p) => s + p.w, 0) + gap * (parts.length - 1)
      return { f, parts, w: Math.max(valueW, measure(f.label, fLabel)) }
    })
    const total = cols.reduce((s, c) => s + c.w, 0) + PAD * 2 * (cols.length - 1)
    if (total > width && big > 40) continue
    let x = x0
    const out: string[] = []
    cols.forEach((c, i) => {
      if (i) {
        out.push(`<path d="M${f1(x - PAD)} ${baseline - big * 0.8}V${baseline + 34}" stroke="${col.border}" stroke-width="2"/>`)
      }
      let px = x
      for (const p of c.parts) {
        out.push(text(px, baseline, p.s, p.font, p.fill))
        px += p.w + gap
      }
      out.push(text(x, baseline + 32, c.f.label, fLabel, col.muted))
      x += c.w + PAD * 2
    })
    return out.join('')
  }
  return ''
}

/** The whole-line profile in the app's grade colours, final 20 km tinted, climbs numbered */
function profileCard(page: RaceLinePage, lang: RaceLang, box: { x: number; y: number; w: number; h: number }, col: OgColors, measure: Measure): string {
  const l = page.line
  const p = l.profile
  const x0 = box.x + 24
  const x1 = box.x + box.w - 24
  const top = box.y + 50
  const bottom = box.y + box.h - 18
  const eles = p.map((q) => q[1])
  const lo = Math.floor((Math.min(...eles) - 20) / 100) * 100
  const hi = Math.max(lo + 200, Math.ceil((Math.max(...eles) + 20) / 100) * 100)
  const x = (km: number) => x0 + (km / Math.max(0.1, l.km)) * (x1 - x0)
  const y = (e: number) => top + (1 - (e - lo) / (hi - lo)) * (bottom - top)
  const d = p.map(([k, e], i) => `${i ? 'L' : 'M'}${f1(x(k))} ${f1(y(e))}`).join('')
  const area = `${d}L${f1(x1)} ${box.y + box.h - 1}L${f1(x0)} ${box.y + box.h - 1}Z`
  // One stroke coloured by grade: a hard-stop gradient along x (as race-graphics profileGeometry)
  const stops: string[] = []
  let last = -1
  for (let i = 1; i < p.length; i++) {
    const dk = (p[i][0] - p[i - 1][0]) * 1000
    if (dk <= 0) continue
    const g = gradeIndex(((p[i][1] - p[i - 1][1]) / dk) * 100)
    if (g === last) continue
    const o = ((x(p[i - 1][0]) - x0) / (x1 - x0)).toFixed(4)
    if (last >= 0) stops.push(`<stop offset="${o}" stop-color="${col.grades[last]}"/>`)
    stops.push(`<stop offset="${o}" stop-color="${col.grades[g]}"/>`)
    last = g
  }
  if (last >= 0) stops.push(`<stop offset="1" stop-color="${col.grades[last]}"/>`)
  const fz = x(Math.max(0, l.km - 20))
  const eleAt = (km: number) => {
    const i = p.findIndex(([k]) => k >= km)
    if (i <= 0) return p[Math.max(0, i)][1]
    const [k0, e0] = p[i - 1]
    const [k1, e1] = p[i]
    return k1 === k0 ? e1 : e0 + ((km - k0) / (k1 - k0)) * (e1 - e0)
  }
  // Climb discs above the line; a disc closer than 26 px to the one before it is raised a step
  const climbs = [...l.climbs].sort((a, b) => a.km - b.km)
  let prevX = -100
  let level = 0
  const discs = climbs.map((cl, i) => {
    const cx = x(cl.km)
    level = cx - prevX < 26 ? Math.min(2, level + 1) : 0
    prevX = cx
    const cy = Math.max(box.y + 16, y(eleAt(cl.km)) - 18 - level * 24)
    return `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="11" fill="${col.mountain}" stroke="${col.card}" stroke-width="2"/>${text(cx, cy + 4.5, String(i + 1), { family: 'sans', weight: 600, size: 13 }, col.ink, 'middle')}`
  }).join('')
  const legend = text(box.x + 24, box.y + 30, RACE_COPY[lang].race.elevation, { family: 'display', weight: 600, size: 22 }, col.text)
  // The zone label starts at the zone; when the zone is narrower than the label, it ends at the card's edge
  const fzFont: OgFont = { family: 'sans', weight: 600, size: 15 }
  const fzText = RACE_COPY[lang].race.finalZone
  const fzLabel = fz + 10 + measure(fzText, fzFont) <= box.x + box.w - 12
    ? text(fz + 10, box.y + 30, fzText, fzFont, col.muted)
    : text(box.x + box.w - 12, box.y + 30, fzText, fzFont, col.muted, 'end')
  return `<defs><linearGradient id="og-g" gradientUnits="userSpaceOnUse" x1="${f1(x0)}" x2="${f1(x1)}" y1="0" y2="0">${stops.join('')}</linearGradient><linearGradient id="og-a" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${col.text}" stop-opacity=".16"/><stop offset="1" stop-color="${col.text}" stop-opacity="0"/></linearGradient><clipPath id="og-c"><rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="14"/></clipPath></defs>`
    + `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="14" fill="${col.card}" stroke="${col.border}" stroke-width="2"/>`
    + `<g clip-path="url(#og-c)"><rect x="${f1(fz)}" y="${box.y}" width="${f1(box.x + box.w - fz)}" height="${box.h}" fill="#eceff3" fill-opacity=".06"/>`
    + `<path d="${area}" fill="url(#og-a)"/><path d="${d}" fill="none" stroke="#000" stroke-opacity=".6" stroke-width="8" stroke-linejoin="round" stroke-linecap="round"/><path d="${d}" fill="none" stroke="url(#og-g)" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round"/></g>`
    + legend + fzLabel + discs
}

/** "{start} → {finish}" in Barlow 600, the arrow in Geist (Barlow has none), shrunk to fit */
function townsLine(start: string, finish: string, x: number, y: number, width: number, measure: Measure, fill: string): string {
  for (let size = 42; size >= 26; size -= 2) {
    const town: OgFont = { family: 'display', weight: 600, size }
    const arrow: OgFont = { family: 'sans', weight: 400, size: Math.round(size * 0.8) }
    const gap = size * 0.28
    const a = measure(start, town)
    const b = measure('\u2192', arrow)
    if (a + b + measure(finish, town) + 2 * gap > width && size > 26) continue
    return text(x, y, start, town, fill) + text(x + a + gap, y - size * 0.06, '\u2192', arrow, fill) + text(x + a + gap + b + gap, y, finish, town, fill)
  }
  return ''
}

export interface OgCardInput {
  page: RacePageData
  lang: RaceLang
  today: string
  curated: CuratedData
  logo: string
  colors: OgColors
  measure: Measure
}

/** The card as an SVG document (1200x630), ready for the rasteriser */
export function ogCardSvg({ page, lang, today, curated, logo, colors: col, measure }: OgCardInput): string {
  const c = RACE_COPY[lang]
  const L = 64
  const W = OG_W - 2 * L
  const out: string[] = []
  out.push(`<rect width="${OG_W}" height="${OG_H}" fill="${col.ink}"/>`)
  // Mark and date on one line
  out.push(`<image x="${L}" y="40" width="48" height="48" xlink:href="${logo}"/>`)
  out.push(text(L + 62, 76, 'RidePlanner', { family: 'display', weight: 700, size: 32 }, col.text))
  out.push(text(OG_W - L, 74, dateLine(page, lang, today), { family: 'sans', weight: 600, size: 24 }, col.muted, 'end'))

  if (page.kind === 'race') {
    const title = fitTitle(eventName(page, lang), W, measure, 96, 64)
    const lh = title.size * 0.95
    let y = 120 + title.size * 0.72
    for (const line of title.lines) {
      out.push(text(L, y, line, { family: 'display', weight: 700, size: title.size }, col.text))
      y += lh
    }
    y += 46 - lh
    out.push(townsLine(page.start.name, page.finish.name, L, y, W, measure, col.muted))
    y += 40
    const eyebrow = page.line.source === 'organiser' ? c.race.eyebrowOrganiser : c.race.eyebrowOurLine
    out.push(text(L, y, eyebrow, { family: 'sans', weight: 400, size: 21 }, col.muted))
    const figY = y + 70
    out.push(figuresRow(ogFigures(page, lang, curated), L, figY, W, measure, col))
    const cardY = figY + 62
    out.push(profileCard(page, lang, { x: L, y: cardY, w: W, h: OG_H - 36 - cardY }, col, measure))
  } else {
    const title = fitTitle(pageH1(page, lang), W, measure, 88, 56)
    const lh = title.size * 0.95
    let y = 300 + title.size * 0.72 - (title.lines.length - 1) * lh
    for (const line of title.lines) {
      out.push(text(L, y, line, { family: 'display', weight: 700, size: title.size }, col.text))
      y += lh
    }
    // No line on a cols page, so no eyebrow: the names and our listed sides only
    out.push(figuresRow(ogFigures(page, lang, curated), L, y + 100 - lh, W, measure, col))
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${OG_W}" height="${OG_H}" viewBox="0 0 ${OG_W} ${OG_H}">${out.join('')}</svg>`
}

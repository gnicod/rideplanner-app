import type { RaceLang } from './schema'

/**
 * The race page's drawings (council 23, RD1): the map card, the grade-coloured profiles and the
 * per-km strip. Inline SVG and a few HTML labels, no tiles, no script. Pure: the layout
 * functions are exported for src/lib/race-redesign.test.ts.
 *
 * Colours are classes (`g0`..`g5`, the app's grade ramp thresholds, config/palette gradeColor):
 * page.css maps them to the grade tokens, the band to their dark-theme values.
 */

const LOCALE: Record<RaceLang, string> = { en: 'en-GB', fr: 'fr-FR', es: 'es-ES' }

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export const num = (n: number, lang: RaceLang, digits = 0) =>
  new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n)

/** The app's grade ramp index (config/palette gradeColor thresholds) */
export function gradeIndex(pct: number): number {
  if (pct < -1) return 0
  if (pct < 1) return 1
  if (pct < 4) return 2
  if (pct < 7) return 3
  if (pct < 11) return 4
  return 5
}

/**
 * "+11" / "\u22124" / "0": a whole number like the app's KmStrip (Math.round, Camille's RD1
 * check), a true minus sign. The value is the builder's measured one (final20Grades)
 */
export function signedGrade(g: number, lang: RaceLang): string {
  const v = Math.round(g) || 0
  const body = num(Math.abs(v), lang)
  return v > 0 ? `+${body}` : v < 0 ? `\u2212${body}` : body
}

// ---------------------------------------------------------------- profiles

type Profile = [number, number][]

function eleAt(p: Profile, km: number): number {
  if (km <= p[0][0]) return p[0][1]
  for (let i = 1; i < p.length; i++) {
    if (p[i][0] >= km) {
      const [k0, e0] = p[i - 1]
      const [k1, e1] = p[i]
      return k1 === k0 ? e1 : e0 + ((km - k0) / (k1 - k0)) * (e1 - e0)
    }
  }
  return p[p.length - 1][1]
}

export interface ProfileLabel {
  n: number
  km: number
  name: string
  /** "623 m" (our DEM), when we have it */
  ele?: string
}

interface ProfileOpts {
  profile: Profile
  from: number
  to: number
  /** viewBox height; the width is always 1000 (preserveAspectRatio none) */
  h: number
  padTop: number
  id: string
}

function profileGeometry({ profile, from, to, h, padTop }: ProfileOpts) {
  const W = 1000
  const pts = profile.filter(([k]) => k >= from - 1e-6 && k <= to + 1e-6)
  if (!pts.length || pts[0][0] > from) pts.unshift([from, eleAt(profile, from)])
  if (pts[pts.length - 1][0] < to) pts.push([to, eleAt(profile, to)])
  const eles = pts.map((p) => p[1])
  const lo = Math.floor((Math.min(...eles) - 20) / 100) * 100
  const hi = Math.max(lo + 200, Math.ceil((Math.max(...eles) + 20) / 100) * 100)
  const x = (k: number) => ((k - from) / Math.max(0.1, to - from)) * W
  const y = (e: number) => padTop + (1 - (e - lo) / (hi - lo)) * (h - padTop - 4)
  const d = pts.map(([k, e], i) => `${i ? 'L' : 'M'}${x(k).toFixed(1)} ${y(e).toFixed(1)}`).join('')
  // One stroke coloured by grade: a hard-stop gradient along x
  const stops: string[] = []
  let last = -1
  for (let i = 1; i < pts.length; i++) {
    const dk = (pts[i][0] - pts[i - 1][0]) * 1000
    if (dk <= 0) continue
    const c = gradeIndex(((pts[i][1] - pts[i - 1][1]) / dk) * 100)
    if (c === last) continue
    const o = (x(pts[i - 1][0]) / W).toFixed(3)
    if (last >= 0) stops.push(`<stop offset="${o}" class="g${last}"/>`)
    stops.push(`<stop offset="${o}" class="g${c}"/>`)
    last = c
  }
  if (last >= 0) stops.push(`<stop offset="1" class="g${last}"/>`)
  return { d, area: `${d}L${W} ${h}L0 ${h}Z`, stops: stops.join(''), x, y, lo, hi, W }
}

/** Grid lines and metre labels (HTML gutter: readable under preserveAspectRatio none) */
function yAxis(g: ReturnType<typeof profileGeometry>, h: number, lang: RaceLang) {
  const ticks = [...new Set([g.lo, Math.round((g.lo + g.hi) / 200) * 100, g.hi])]
  return {
    labels: ticks.map((e) => `<span style="top:${((g.y(e) / h) * 100).toFixed(1)}%">${num(e, lang)} m</span>`).join(''),
    grid: ticks.map((e) => `<path class="gr" d="M0 ${g.y(e).toFixed(1)}H1000"/>`).join(''),
  }
}

/**
 * Numbered climb labels on a profile, as % positions. A label closer than 7% to the one before
 * it gets a raised level (`r1`, `r2`): CSS lifts it on a phone, where 7% is about one disc
 */
export function labelLevels(lefts: number[]): number[] {
  const levels: number[] = []
  let prev = -100
  let level = 0
  for (const left of lefts) {
    level = left - prev < 7 ? Math.min(2, level + 1) : 0
    levels.push(level)
    prev = left
  }
  return levels
}

/** The hero's elevation dock: the whole line, final 20 km tinted, climbs numbered (names where they fit) */
export function heroProfile(profile: Profile, km: number, labels: ProfileLabel[], opts: { alt: string; finalZone: string; lang: RaceLang }): string {
  const h = 200
  const g = profileGeometry({ profile, from: 0, to: km, h, padTop: 30, id: 'gh' })
  const ax = yAxis(g, h, opts.lang)
  const fz = g.x(Math.max(0, km - 20))
  const lefts = labels.map((l) => (l.km / km) * 100)
  const levels = labelLevels(lefts)
  const tops = labels.map((l) => (g.y(eleAt(profile, l.km)) / h) * 100)
  // On a phone a raised label climbs from the highest top of its run, so the run is a staircase
  const phoneTops = tops.map((t, i) => {
    let lo = t
    for (let j = i; j > 0 && levels[j]; j--) lo = Math.min(lo, tops[j - 1])
    for (let j = i + 1; j < levels.length && levels[j]; j++) lo = Math.min(lo, tops[j])
    return lo
  })
  let named = -100
  const labs = labels.map((l, i) => {
    const left = lefts[i]
    const top = tops[i]
    // Names greedy left to right, never inside the final 20 km zone (its own label sits there)
    const room = left - named > 9 && l.km < km - 20
    if (room) named = left + l.name.length * 0.62
    return `<span class="clb${room ? ' nm' : ''}${levels[i] ? ` r${levels[i]}` : ''}" style="left:${left.toFixed(1)}%;top:${top.toFixed(1)}%${phoneTops[i] !== top ? `;--pt:${phoneTops[i].toFixed(1)}%` : ''}"><i>${l.n}</i>${room ? `<em>${esc(l.name)}</em>` : ''}</span>`
  }).join('')
  const step = km > 150 ? 40 : km > 60 ? 20 : 10
  const ticks: string[] = []
  // Ticks past 80% give way to the end label on a phone (class "xn")
  for (let k = 0; k <= km - step * 0.6; k += step) ticks.push(`<span${k / km > 0.8 ? ' class="xn"' : ''} style="left:${((k / km) * 100).toFixed(1)}%">${num(k, opts.lang)}</span>`)
  ticks.push(`<span class="xe" style="left:100%">${num(km, opts.lang, 1)} km</span>`)
  return `<figure class="pf hpf"><div class="pp"><div class="yl">${ax.labels}</div><div class="ps"><svg viewBox="0 0 1000 ${h}" preserveAspectRatio="none" role="img" aria-label="${esc(opts.alt)}"><defs><linearGradient id="gh" gradientUnits="userSpaceOnUse" x1="0" x2="1000" y1="0" y2="0">${g.stops}</linearGradient><linearGradient id="ah" x1="0" x2="0" y1="0" y2="1"><stop offset="0" class="af0"/><stop offset="1" class="af1"/></linearGradient></defs><rect class="fz" x="${fz.toFixed(1)}" y="0" width="${(1000 - fz).toFixed(1)}" height="${h}"/>${ax.grid}<path d="${g.area}" fill="url(#ah)"/><path class="cas" d="${g.d}"/><path class="gl" d="${g.d}" stroke="url(#gh)"/></svg><div class="labs" aria-hidden="true">${labs}</div><span class="fzl" style="left:${((fz / 1000) * 100).toFixed(1)}%">${esc(opts.finalZone)}</span></div></div><div class="xax" aria-hidden="true">${ticks.join('')}</div></figure>`
}

/** The finale card's zoom profile (km to go axis), its summits labelled, dashed stretch bounds */
export function finaleProfile(profile: Profile, km: number, labels: ProfileLabel[], boundsKm: number[], lang: RaceLang): string {
  const h = 220
  const from = Math.max(0, km - 20)
  const g = profileGeometry({ profile, from, to: km, h, padTop: 40, id: 'gf' })
  const ax = yAxis(g, h, lang)
  const span = km - from
  const labs = labels.map((l) => {
    const left = ((l.km - from) / span) * 100
    const top = (g.y(eleAt(profile, l.km)) / h) * 100
    // Near the right edge the label hangs to the left of its summit
    return `<span class="fl${left > 62 ? ' fr' : ''}" style="left:${left.toFixed(1)}%;top:${top.toFixed(1)}%"><i>${l.n}</i><em>${esc(l.name)}</em>${l.ele ? ` <small class="nw">${esc(l.ele)}</small>` : ''}</span>`
  }).join('')
  const bounds = boundsKm.map((b) => `<path class="sb" d="M${g.x(b).toFixed(1)} 30V${h}"/>`).join('')
  return `<div class="pp"><div class="yl">${ax.labels}</div><div class="ps"><svg viewBox="0 0 1000 ${h}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="gf" gradientUnits="userSpaceOnUse" x1="0" x2="1000" y1="0" y2="0">${g.stops}</linearGradient><linearGradient id="af" x1="0" x2="0" y1="0" y2="1"><stop offset="0" class="af0"/><stop offset="1" class="af1"/></linearGradient></defs>${ax.grid}${bounds}<path d="${g.area}" fill="url(#af)"/><path class="cas" d="${g.d}"/><path class="gl" d="${g.d}" stroke="url(#gf)"/></svg><div class="labs" aria-hidden="true">${labs}</div></div></div>`
}

/**
 * The per-km strip: 20 cells, 20 km to go first, each the value the builder measured
 * (line.final20Grades, the FIT sectors' own). Two rows of ten on a phone, labelled "20–11"
 * and "10–1"; the km-to-go axis sits above the strip there and under it on a laptop
 */
export function kmStrip(grades: number[], opts: { alt: string; axisToGo: string; axisFinish: string; lang: RaceLang }): string {
  const cell = (g: number) => `<span class="g${gradeIndex(g)}">${signedGrade(g, opts.lang)}</span>`
  const row = (from: number, cells: number[]) => `<div class="kr"><b class="kl">${from}–${from - 9}</b>${cells.map(cell).join('')}</div>`
  const axis = `<div class="xax kax" aria-hidden="true"><span class="xs" style="left:0">${esc(opts.axisToGo)}</span>${[15, 10, 5].map((k) => `<span style="left:${(((20 - k) / 20) * 100).toFixed(0)}%">${k}</span>`).join('')}<span class="xe" style="left:100%">${esc(opts.axisFinish)}</span></div>`
  return `<div class="kw">${axis}<div class="kms" role="img" aria-label="${esc(opts.alt)}">${row(20, grades.slice(0, 10))}${row(10, grades.slice(10, 20))}</div></div>`
}

// ---------------------------------------------------------------- map card

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export const overlaps = (a: Box, b: Box, pad = 0) =>
  a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad

export interface MapPill extends Box {
  text: string
  /** Where the climb is on the line */
  ax: number
  ay: number
  /** Drawn with a leader line from the anchor (it had to move) */
  leader: boolean
}

export interface MapLayout {
  w: number
  h: number
  course: [number, number][]
  discs: (Box & { cx: number; cy: number; letter: 'A' | 'B' })[]
  towns: (Box & { text: string })[]
  pills: MapPill[]
  /** 10 km in px */
  scalePx: number
}

/** Pills whose anchors are closer than this merge into one ("5·7") */
export const PILL_MERGE_PX = 28
const PILL_H = 20
const DISC_R = 11
const TOWN_H = 18
const TOWN_CHAR_PX = 7.6

const pillW = (text: string) => 12 + text.length * 6.6

/**
 * Lay the map card out: the course projected (equirectangular, latitude-corrected) into w x h,
 * A/B discs, the start and finish town labels beside their discs, and the climb pills, merged
 * within PILL_MERGE_PX, otherwise moved off with a leader line until none overlaps another
 * pill, a disc or a town label, all inside the card. Climbs sit on the outline at their share
 * of the distance (the outline is our line, simplified)
 */
export function layoutMap(
  outline: [number, number][],
  km: number,
  climbs: { n: number; km: number }[],
  towns: { start: string; finish: string },
  w: number,
  h: number,
  pad = 40,
): MapLayout {
  const lat0 = outline.reduce((s, p) => s + p[1], 0) / outline.length
  const k = Math.cos((lat0 * Math.PI) / 180)
  const xs = outline.map((p) => p[0] * k)
  const ys = outline.map((p) => -p[1])
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  const spanX = Math.max(Math.max(...xs) - minX, 1e-6)
  const spanY = Math.max(Math.max(...ys) - minY, 1e-6)
  const s = Math.min((w - 2 * pad) / spanX, (h - 2 * pad) / spanY)
  const ox = (w - spanX * s) / 2
  const oy = (h - spanY * s) / 2
  const course = outline.map((_, i) => [ox + (xs[i] - minX) * s, oy + (ys[i] - minY) * s] as [number, number])
  // 1° of latitude = 111.32 km
  const scalePx = (10 / 111.32) * s

  // Distance along the outline, to place a climb at its share of the line
  const cum = [0]
  for (let i = 1; i < course.length; i++) cum.push(cum[i - 1] + Math.hypot(course[i][0] - course[i - 1][0], course[i][1] - course[i - 1][1]))
  const at = (share: number): [number, number] => {
    const t = Math.max(0, Math.min(1, share)) * cum[cum.length - 1]
    const i = Math.max(1, cum.findIndex((c) => c >= t))
    const f = cum[i] > cum[i - 1] ? (t - cum[i - 1]) / (cum[i] - cum[i - 1]) : 0
    return [course[i - 1][0] + (course[i][0] - course[i - 1][0]) * f, course[i - 1][1] + (course[i][1] - course[i - 1][1]) * f]
  }

  const inside = (b: Box) => b.x >= 2 && b.y >= 2 && b.x + b.w <= w - 2 && b.y + b.h <= h - 2
  const [sx, sy] = course[0]
  const [fx, fy] = course[course.length - 1]
  const discs: MapLayout['discs'] = [
    { cx: sx, cy: sy, letter: 'A', x: sx - DISC_R - 1, y: sy - DISC_R - 1, w: 2 * DISC_R + 2, h: 2 * DISC_R + 2 },
    { cx: fx, cy: fy, letter: 'B', x: fx - DISC_R - 1, y: fy - DISC_R - 1, w: 2 * DISC_R + 2, h: 2 * DISC_R + 2 },
  ]
  const obstacles: Box[] = [...discs]
  const townLabels: MapLayout['towns'] = []
  const placeTown = (text: string, cx: number, cy: number) => {
    const tw = text.length * TOWN_CHAR_PX + 6
    const tries: Box[] = [
      { x: cx + DISC_R + 5, y: cy - TOWN_H / 2, w: tw, h: TOWN_H },
      { x: cx - tw / 2, y: cy + DISC_R + 4, w: tw, h: TOWN_H },
      { x: cx - DISC_R - 5 - tw, y: cy - TOWN_H / 2, w: tw, h: TOWN_H },
      { x: cx - tw / 2, y: cy - DISC_R - 4 - TOWN_H, w: tw, h: TOWN_H },
    ]
    const box = tries.find((b) => inside(b) && !obstacles.some((o) => overlaps(b, o, 2))) ?? tries.find(inside) ?? tries[0]
    townLabels.push({ ...box, text })
    obstacles.push(box)
  }
  placeTown(towns.start, sx, sy)
  if (towns.finish !== towns.start || Math.hypot(fx - sx, fy - sy) > 40) placeTown(towns.finish, fx, fy)

  // Merge climbs whose anchors are within PILL_MERGE_PX (a climb passed twice: "5·7")
  const groups: { ns: number[]; x: number; y: number }[] = []
  for (const c of [...climbs].sort((a, b) => a.n - b.n)) {
    const [x, y] = at(c.km / km)
    const g = groups.find((q) => Math.hypot(q.x - x, q.y - y) < PILL_MERGE_PX)
    if (g) g.ns.push(c.n)
    else groups.push({ ns: [c.n], x, y })
  }
  const pills: MapPill[] = []
  const rings = [0, 30, 46, 64, 84]
  for (const g of groups) {
    const text = g.ns.join('·')
    const pw = pillW(text)
    let chosen: MapPill | null = null
    for (const r of rings) {
      const dirs = r === 0 ? [0] : [0, 1, 2, 3, 4, 5, 6, 7]
      for (const d of dirs) {
        const a = (d * Math.PI) / 4 - Math.PI / 2
        const cx = g.x + r * Math.cos(a)
        const cy = g.y + r * Math.sin(a)
        const box = { x: cx - pw / 2, y: cy - PILL_H / 2, w: pw, h: PILL_H }
        if (!inside(box) || obstacles.some((o) => overlaps(box, o, 2))) continue
        chosen = { ...box, text, ax: g.x, ay: g.y, leader: r > 0 }
        break
      }
      if (chosen) break
    }
    if (!chosen) throw new Error(`races: no room on the map for climb pill ${text}`)
    pills.push(chosen)
    obstacles.push(chosen)
  }
  return { w, h, course, discs, towns: townLabels, pills, scalePx }
}

/** The map card's SVG from a layout (the same drawing at laptop and phone sizes) */
export function mapSvg(l: MapLayout, cls: string, alt: string | null): string {
  const d = l.course.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('')
  const id = `c${cls}`
  const pills = l.pills.map((p) => {
    const cx = p.x + p.w / 2
    const cy = p.y + p.h / 2
    const leader = p.leader ? `<path class="ld" d="M${p.ax.toFixed(1)} ${p.ay.toFixed(1)}L${cx.toFixed(1)} ${cy.toFixed(1)}"/><circle class="la" cx="${p.ax.toFixed(1)}" cy="${p.ay.toFixed(1)}" r="3"/>` : ''
    return `${leader}<g class="cp"><rect x="${p.x.toFixed(1)}" y="${p.y.toFixed(1)}" width="${p.w.toFixed(1)}" height="${p.h}" rx="10"/><text x="${cx.toFixed(1)}" y="${(cy + 4).toFixed(1)}">${esc(p.text)}</text></g>`
  }).join('')
  const discs = l.discs.map((c) => `<g class="mk"><circle cx="${c.cx.toFixed(1)}" cy="${c.cy.toFixed(1)}" r="${DISC_R}"/><text x="${c.cx.toFixed(1)}" y="${(c.cy + 4.5).toFixed(1)}">${c.letter}</text></g>`).join('')
  const towns = l.towns.map((t) => `<text class="town" x="${(t.x + 3).toFixed(1)}" y="${(t.y + 13).toFixed(1)}">${esc(t.text)}</text>`).join('')
  const bar = `<g class="scale"><path d="M16 ${l.h - 16}h${l.scalePx.toFixed(1)}"/><text x="16" y="${l.h - 24}">10 km</text></g>`
  const a11y = alt ? `role="img" aria-label="${esc(alt)}"` : 'aria-hidden="true"'
  return `<svg class="map ${cls}" viewBox="0 0 ${l.w} ${l.h}" ${a11y}><defs><pattern id="d${cls}" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1"/></pattern><path id="${id}" d="${d}"/></defs><rect class="mdots" width="${l.w}" height="${l.h}" fill="url(#d${cls})"/><use class="ch" href="#${id}"/><use class="cc" href="#${id}"/><use class="cl" href="#${id}"/>${pills}${discs}${towns}${bar}</svg>`
}

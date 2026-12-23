// @ts-check
// Shot lists for tools/w3d-shots.mjs: parse and check a JSON list (or the CLI flags) into
// routes, each with the viewpoints to shoot. Pure: no file system, no browser.

export const CAMS = ['chase', 'drone', 'look']
export const QUALITIES = ['full', 'light', 'off', 'auto']
export const SEASONS = ['auto', 'spring', 'summer', 'autumn', 'winter']
export const LIGHTS = ['auto', 'dawn', 'morning', 'midday', 'golden', 'dusk']
export const DEVICES = ['desktop', 'phone']

/** Review defaults: a fixed light and season (shots compare across days), the full tier (the auto governor drops the extras under SwiftShader) */
export const SHOT_DEFAULTS = { cam: ['chase', 'drone'], light: 'midday', season: 'summer', q: 'full', life: true, ui: false }

/**
 * @typedef {{ km: number, cams: string[], light: string, season: string, q: string, life: boolean, ui: boolean, id: string, look?: { bearing: number, up: number, target: 'peak' | null } }} Shot
 * @typedef {{ name: string, source: 'sample' | 'fixture' | 'gpx' | 'share', gpx?: string, share?: string, device: string, maxKm: number, params?: string, surface?: string, shots: Shot[] }} RouteShots
 */

/** @param {unknown} v */
const asList = (v) => (Array.isArray(v) ? v : v === undefined ? [] : [v])

/** File-name safe slug */
export function slug(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '') || 'x'
}

/** The id a shot's files are named by: route, km, light, season, tier, life */
export function shotId(route, shot) {
  const look = shot.look ? `-look${shot.look.target === 'peak' ? 'peak' : shot.look.bearing}-up${shot.look.up}` : ''
  return slug(`${route}-km${shot.km}-${shot.light}-${shot.season}-${shot.q}${shot.life ? '' : '-nolife'}${shot.ui ? '-ui' : ''}${look}`)
}

/**
 * @param {Record<string, unknown>} raw
 * @param {Record<string, unknown>} defaults
 * @param {string} where
 * @returns {Omit<Shot, 'id'>}
 */
function parseShot(raw, defaults, where) {
  const m = { ...SHOT_DEFAULTS, ...defaults, ...raw }
  const km = Number(m.km)
  if (!Number.isFinite(km) || km < 0) throw new Error(`${where}: km must be a number ≥ 0 (got ${JSON.stringify(m.km)})`)
  const cams = asList(m.cam).map(String)
  if (cams.length === 0 || cams.some((c) => !CAMS.includes(c))) throw new Error(`${where}: cam must be chase, drone or look (got ${JSON.stringify(m.cam)})`)
  // cam "look": a fixed view from the rider (`up` metres over it) toward a compass `bearing` (0 = N, 90 = E) or the horizon's first peak
  const look = cams.includes('look') ? { bearing: Number(m.bearing ?? 0), up: Number(m.up ?? 3), target: m.bearing === 'peak' ? /** @type {'peak'} */ ('peak') : null } : undefined
  const light = String(m.light)
  if (!LIGHTS.includes(light)) throw new Error(`${where}: light must be one of ${LIGHTS.join(', ')} (got ${light})`)
  const season = String(m.season)
  if (!SEASONS.includes(season)) throw new Error(`${where}: season must be one of ${SEASONS.join(', ')} (got ${season})`)
  const q = String(m.q)
  if (!QUALITIES.includes(q)) throw new Error(`${where}: q must be one of ${QUALITIES.join(', ')} (got ${q})`)
  return { km, cams: [...new Set(cams)], light, season, q, life: m.life !== false && m.life !== 0 && m.life !== '0', ui: !!m.ui, ...(look ? { look } : {}) }
}

/**
 * A shot list: `{ routes: [{ name, source | gpx | share, shots? }], device?, maxKm?, defaults?, shots: [{ km, cam?, light?, season?, q?, life?, ui?, bearing?, up? }] }`.
 * A route's own `shots` replace the top-level ones. Any shot field may be a list (km: [2, 6],
 * light: ['dawn', 'dusk']): the shot expands to every combination.
 * @param {unknown} json
 * @returns {RouteShots[]}
 */
export function parseShotList(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('shot list: expected an object with routes and shots')
  const top = /** @type {Record<string, any>} */ (json)
  const routes = asList(top.routes)
  if (routes.length === 0) throw new Error('shot list: no routes')
  const device = String(top.device ?? 'desktop')
  if (!DEVICES.includes(device)) throw new Error(`shot list: device must be desktop or phone (got ${device})`)
  const defaults = top.defaults && typeof top.defaults === 'object' ? top.defaults : {}
  const names = new Set()
  return routes.map((r, ri) => {
    const where = `routes[${ri}]`
    if (!r || typeof r !== 'object') throw new Error(`${where}: expected an object`)
    let source
    if (r.gpx) source = 'gpx'
    else if (r.share) source = 'share'
    else if (r.source === 'sample' || r.source === 'fixture') source = r.source
    else throw new Error(`${where}: give gpx, share, or source "sample" / "fixture"`)
    const name = slug(r.name ?? (source === 'gpx' ? String(r.gpx).split('/').pop()?.replace(/\.gpx$/i, '') : source === 'share' ? `share-${r.share}` : source === 'sample' ? 'alpe' : 'fixture'))
    if (names.has(name)) throw new Error(`${where}: route name "${name}" used twice`)
    names.add(name)
    const rawShots = asList(r.shots ?? top.shots)
    if (rawShots.length === 0) throw new Error(`${where}: no shots`)
    const ids = new Map()
    const shots = rawShots.flatMap((s, si) => expand(s).map((one) => parseShot(one, { ...defaults, ...(r.defaults ?? {}) }, `${where}.shots[${si}]`))).map((s) => {
      let id = shotId(name, s)
      const n = (ids.get(id) ?? 0) + 1
      ids.set(id, n)
      if (n > 1) id = `${id}-${n}`
      return { ...s, id }
    })
    const maxKm = Number(r.maxKm ?? top.maxKm ?? 0)
    return { name, source, ...(source === 'gpx' ? { gpx: String(r.gpx) } : {}), ...(source === 'share' ? { share: String(r.share) } : {}), device: String(r.device ?? device), maxKm: Number.isFinite(maxKm) ? maxKm : 0, ...(r.params ? { params: String(r.params) } : {}), ...(r.surface ? { surface: String(r.surface) } : {}), shots }
  })
}

/** One shot with list fields (except cam, which is per shot) into every combination */
export function expand(shot) {
  if (!shot || typeof shot !== 'object') return [shot]
  let out = [{}]
  for (const [k, v] of Object.entries(shot)) {
    const vals = Array.isArray(v) && k !== 'cam' ? v : [v]
    out = out.flatMap((o) => vals.map((x) => ({ ...o, [k]: x })))
  }
  return out
}

/**
 * The CLI shorthand into a shot list: --route sample|fixture|<file.gpx>|share:<id> (repeatable,
 * or comma separated), --km 1,4,9, --cam chase,drone, --light, --season, --q, --life 0, --device, --max-km
 * @param {Record<string, string | boolean | undefined>} flags
 */
export function shotListFromFlags(flags) {
  const routes = String(flags.route ?? 'sample').split(',').filter(Boolean).map((r) => {
    if (r === 'sample' || r === 'fixture') return { source: r }
    if (r.startsWith('share:')) return { share: r.slice(6) }
    if (/\.gpx$/i.test(r)) return { gpx: r }
    throw new Error(`--route ${r}: use sample, fixture, a .gpx path or share:<id>`)
  })
  const list = (v) => (v === undefined || v === true ? undefined : String(v).split(',').filter(Boolean))
  /** @type {Record<string, unknown>} */
  const shot = { km: (list(flags.km) ?? ['1']).map(Number) }
  if (flags.cam !== undefined) shot.cam = list(flags.cam)
  for (const k of ['light', 'season', 'q']) if (flags[k] !== undefined) shot[k] = list(flags[k])
  if (flags.life !== undefined) shot.life = !(flags.life === '0' || flags.life === 'false')
  if (flags.ui) shot.ui = true
  return { routes, device: flags.device ?? 'desktop', maxKm: Number(flags['max-km'] ?? 0), shots: [shot] }
}

/**
 * argv into flags: `--key value`, `--key=value`, bare `--flag` is true
 * @param {string[]} argv
 */
export function parseArgs(argv) {
  /** @type {Record<string, string | boolean>} */
  const flags = {}
  const rest = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith('--')) {
      rest.push(a)
      continue
    }
    const eq = a.indexOf('=')
    if (eq > 0) flags[a.slice(2, eq)] = a.slice(eq + 1)
    else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) flags[a.slice(2)] = argv[++i]
    else flags[a.slice(2)] = true
  }
  return { flags, rest }
}

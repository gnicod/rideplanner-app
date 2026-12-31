import { raceBends } from './race-bends'
import { sequence, tourLine } from './tour-sequence'
import { navacellesAngle } from './navacelles'
import traces from './stage-bearings.json'
import { tourSites } from './tour-sites'
import { frenchApproach } from './french-approaches'

type Site = keyof typeof tourSites
type Roadside = Exclude<Site, 'gt-peyrou' | 'gt-sacre-coeur'>
type Setting =
  | 'quay'
  | 'piazza'
  | 'temple'
  | 'circuit'
  | 'lift'
  | 'village'
  | 'fort'
  | 'lodge'
  | 'summit'
  | 'avenue'
  | 'estate'
  | 'vines'
  | 'cliff'
  | 'park'
  | 'works'
  | 'river'
  | 'airfield'
  | 'ridge'
  | 'ruins'

// The signed offset uses the terrain's banks (negative is seaward on a
// coastal stage). Facade angle is measured from the road towards oncoming
// riders. The last three columns direct the reveal, in metres and degrees.
type Placement = [
  label: string,
  setting: Setting,
  bankM: number,
  facade: number,
  scale: number,
  rise: number,
  previewM: number,
]
const placements: Record<Roadside, Placement> = {
  'gt-miramare': ['Miramare', 'quay', -36, 43, 1.22, 1.3, 74],
  'gt-koper': ['Koper · Capodistria', 'piazza', 30, 70, 1.08, 0, 67],
  'gt-canova': ['Possagno', 'temple', 0, 90, 1.34, 0, 103],
  'gt-misano': ['Misano Adriatico', 'circuit', -28, 2, 1.21, 0, 75],
  'gt-sibillini': ['Sassotetto', 'lift', -53, 32, 1.1, 2, 107],
  'gt-lanciano': ['Lanciano', 'river', 34, 48, 1.12, 0.1, 76],
  'gt-campo': ['Campo di Giove', 'village', -43, 65, 1.14, 0.4, 90],
  'gt-napoli': ['Coroglio', 'quay', 36, 14, 1.12, 2.1, 83],
  'gt-livata': ['Monte Livata', 'lodge', -35, 37, 1, 0.8, 77],
  'gt-norcia': ['Norcia', 'fort', -16, 22, 0.86, 0.4, 39],
  'gt-mugello': ['Scarperia', 'circuit', -36, 2, 1.12, 0, 90],
  'gt-due-santi': ['Passo dei Due Santi', 'lodge', -32, 51, 1.1, 1.5, 69],
  'gt-reggio': ['Piazza Prampolini', 'piazza', 32, 52, 1.17, 0.1, 71],
  'gt-bobbio': ['Piani di Bobbio', 'summit', -62, 46, 1.14, 2, 123],
  'gt-milano': ['Piazza del Duomo', 'avenue', -56, -90, 1.75, 0.1, 121],
  'gt-aprica': ['Aprica', 'village', 0, 90, 1, 0, 53],
  'gt-veneto': ['Vo’ · Colli Euganei', 'vines', -44, 47, 1.12, 0.2, 95],
  'gt-campiglio': ['Madonna di Campiglio', 'lodge', -23, 69, 1.14, 1, 75],
  'gt-sacile': ['Piazza del Popolo', 'river', -48, 18, 1.18, 0.2, 102],
  'gt-zoncolan': ['Monte Zoncolan', 'summit', 53, 33, 0.98, 1.2, 109],
  'gt-colosseo': ['Via dei Fori Imperiali', 'ruins', -67, 12, 2.1, 0.1, 141],

  'gt-carlisle': ['Castle Way', 'fort', 31, 36, 1.23, 1.7, 70],
  'gt-mersey': ['Pier Head', 'quay', -52, 38, 1.37, 0, 110],
  'gt-cardiff': ['Castell Caerdydd', 'fort', -30, 15, 1.16, 0.8, 68],
  'gt-cherbourg': ['Cap de la Hague', 'cliff', -102, 32, 1.25, 1, 202],
  'gt-plumelec': ['Plumelec', 'village', 21, 17, 0.94, 1, 54],
  'gt-angers': ['Château d’Angers', 'fort', -58, 12, 1.52, 2.2, 125],
  'gt-chambord': ['Chambord', 'estate', 211, 41, 1, 0, 146],
  'gt-forge': ['Le Creusot', 'works', -26, 40, 1.13, 0.3, 61],
  'gt-colombier': ['Grand Colombier', 'summit', 64, 39, 1.35, 6.6, 129],
  'gt-sallanches': ['Sallanches', 'village', -46, 29, 1.17, 0.2, 99],
  'gt-saisies': ['Les Saisies', 'lift', -32, 39, 1.06, 1.1, 72],
  'gt-valence': ['Champ de Mars', 'park', 27, 30, 1, 0.35, 61],
  'gt-mende': ['Mende · Brenoux', 'airfield', 26, 28, 1, 0.45, 59],
  'gt-albi': ['Sainte-Cécile', 'river', 87, 9, 1.63, 0.5, 184],
  'gt-capitole': ['Place du Capitole', 'piazza', -38, 53, 1.25, 0.2, 81],
  'gt-pau': ['Boulevard des Pyrénées', 'estate', -43, 61, 1.2, 1.1, 90],
  'gt-portet': ['Col du Portet', 'ridge', 9, 27, 0.86, 1.4, 63],
  'gt-laruns': ['Laruns · Ossau', 'village', -22, 34, 1, 0.1, 52],
  'gt-libourne': ['Libourne', 'vines', 66, 22, 1.4, 1.2, 136],
}

export function approachPlan(site: Site | undefined) {
  if (!site || site === 'gt-peyrou' || site === 'gt-sacre-coeur') return
  const [label, setting, bankM, facade, scale, rise, previewM] = placements[site]
  return {
    site,
    label,
    setting,
    bankM,
    facade,
    scale,
    rise,
    previewM,
  }
}
export type ApproachPlan = NonNullable<ReturnType<typeof approachPlan>>

// Preserve distances to the line on the final approach. An earlier passage
// stays at the same race fraction when the virtual stage changes duration.
export function sightStation(site: Site, length: number) {
  const end = site === 'gt-sacre-coeur' ? null : traces[site].finishM
  // The Laruns square is a detour beyond the GPX finish. On short
  // rides keep the square in the valley, below the Marie Blanque descent.
  if (site === 'gt-laruns' && end != null) return length - Math.min(end, length * (1 - tourSites[site].fraction))
  return end == null ? length * tourSites[site].fraction : length - Math.max(0, end)
}

// Derived from the 2027 GPX tracks in tools/grand-tour-review/passages.json.
// Local, clockwise bearings every 20 m, starting 1,200 m before the pass.
// Hairpins are softened for the forward-only terrain and the ends blend
// with the regional road. Through the estate we retain the full sweep.
export function stageApproach(site: Site | undefined, length: number, mirrored: boolean) {
  if (!site) return
  const stops = sequence(site, length)
  return raceBends(site, length, stops, regionalApproach(site, length, mirrored, stops))
}

function regionalApproach(site: Site, length: number, mirrored: boolean, stops: ReturnType<typeof sequence>) {
  const line = tourLine(site)
  const custom = frenchApproach(site, length)
  const trace = site === 'gt-sacre-coeur' ? undefined : traces[site]
  const pivot = sightStation(site, length)
  const plan = approachPlan(site)
  const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
  const tourmalet = stops.find((p) => p.name === 'Col du Tourmalet')
  const regional = (s: number, normal: number) => {
    if (line) {
      const samples = line.headings
      const x = Math.max(0, Math.min(samples.length - 1, (s / length) * (samples.length - 1)))
      const i = Math.min(samples.length - 2, Math.floor(x))
      normal = ((samples[i] + (samples[i + 1] - samples[i]) * smooth(x - i)) * Math.PI) / 180
    }
    // A continuous tangent keeps multi-part buildings rigid. Blend the
    // preceding road gently towards the side visible to the rider.
    for (const p of stops) {
      const u = s - p.station
      if (p.name === 'Ponte Real Ferdinando') continue
      if (p.name === 'Tour Eiffel') {
        // First the alignment of the avenue, then the turn onto the Seine
        // embankment. The tower moves gradually from ahead to rider right.
        const k = smooth((u + 560) / 118) * (1 - smooth((u - 145) / 58))
        const quay =
          0.185 * (1 - smooth((u + 412) / 142)) - 0.08 * smooth((u + 300) / 98) * (1 - smooth((u + 188) / 91))
        normal += (quay - normal) * k
        continue
      }
      if (p.crossing || p === tourmalet) continue
      if (p.nav || Math.abs(u) > p.half + 22) continue
      const weight = 1 - smooth((Math.abs(u) - p.half * 0.44) / (p.half * 0.56 + 22))
      if (p.build) {
        const lead = (p.side ?? 1) * 0.19 * smooth((u + 126) / 57) * (1 - smooth((u + 60) / 24))
        normal += (lead - normal) * weight
      } else if (['bridge', 'coast', 'river', 'city', 'town'].includes(p.scene)) normal *= 1 - 0.62 * weight
    }
    if (!trace) return custom?.(s, normal) ?? normal
    if (site === 'gt-mende') {
      const local = s - length / 3
      if (Math.abs(local) < 650) {
        const blend = smooth((Math.abs(local) - 518) / 132)
        return normal * blend + navacellesAngle(local) * (1 - blend)
      }
    }
    const u = s - pivot
    const delta = s - (trace.detour || site === 'gt-portet' ? length : pivot)
    const p = (delta + 1200) / 20
    const j = Math.floor(p)
    const blend = smooth((delta + 1200) / 160) * smooth((380 - delta) / 110)
    let angle = normal
    if (blend > 0) {
      const a = trace.bearings[j]
      const b = trace.bearings[j + 1]
      const measured = ((a + (b - a) * (p - j)) * Math.PI) / 180
      angle += (measured - normal) * blend
    }
    if (custom) return custom(s, angle)
    if (!plan) return angle
    if (site === 'gt-chambord') return angle
    // Keep the crossing of Corso Roma straight through both arch feet.
    if (site === 'gt-aprica' || site === 'gt-canova') return angle * smooth((Math.abs(u) - 65) / 75)
    // Taper only the last turn into a sightline. Keep room for the wall
    // and pavement on the inside, especially at compressed town squares.
    const facing = Math.sign(plan.bankM) * (mirrored ? -1 : 1)
    const depth = plan.previewM
    const street = plan.setting === 'circuit' ? 0 : Math.min(0.38, (Math.abs(plan.bankM) / depth) * 0.64)
    const lead = smooth((u + depth + 120) / 90) * (1 - smooth((u + depth - 10) / (depth - 10)))
    const turn = trace.detour
      ? facing * street * lead
      : angle * (1 - 0.64 * smooth((u + depth + 85) / 75) * smooth((80 - u) / 70)) + facing * street * 0.47 * lead
    const weight = smooth((u + depth + 136) / 95) * smooth((150 - u) / 90)
    return angle + (turn - angle) * weight
  }

  // Anchor the local crossing after blending both the route and finish traces.
  // At low FTP the Portet finish trace reaches back into the pass.
  // Apply the saddle last so it keeps the same bends at every duration.
  if (tourmalet) {
    return (s: number, normal: number) => {
      const u = s - tourmalet.station
      const base = regional(s, normal)
      if (Math.abs(u) >= 240) return base
      // Stage 18 GPX from Barèges, relative to the tangent through
      // the saddle. The spur curls left before the final right turn
      // up to the Géant. A second right turn leads down to La Mongie.
      // Ease the oblique exit so the outer terrain rows stay ordered.
      const k = 1 - smooth((Math.abs(u) - 154) / 86)
      const turn =
        -1.35 + 0.18 * smooth((u + 192) / 34) +
        0.43 * smooth((u + 134) / 34) -
        0.64 * smooth((u + 88) / 29) +
        1.38 * smooth((u + 51) / 43) +
        1.41 * smooth((u - 24) / 59)
      return base + (turn - base) * k
    }
  }
  const bridge = stops.find((p) => p.name === 'Ponte Real Ferdinando')
  if (bridge) {
    return (s: number, normal: number) => {
      const u = s - bridge.station
      const base = regional(s, normal)
      // SS7 skirts the former approach on the Minturno side, straightens
      // before the river, then bears left on the Campania bank.
      const k = smooth((u + 355) / 89) * (1 - smooth((u - 242) / 70))
      const appia =
        1.12 * (1 - smooth((u + 215) / 66)) -
        0.64 * smooth((u + 188) / 47) * (1 - smooth((u + 118) / 68)) -
        0.21 * smooth((u - 114) / 92)
      return base + (appia - base) * k
    }
  }
  const crossing = stops.find((p) => p.crossing)
  if (!crossing) return regional
  return (s: number, normal: number) => {
    const u = s - crossing.station
    const base = regional(s, normal)
    if (Math.abs(u) >= 260) return base
    const k = 1 - smooth((Math.abs(u) - 174) / 86)
    const deck =
      crossing.crossing === 'caille'
        ? -0.53 * (1 - smooth((u + 235) / 109)) - 0.84 * smooth((u - 119) / 96)
        : crossing.crossing === 'roselend'
          ? -0.35 * (1 - smooth((u + 205) / 136)) - 0.23 * smooth((u - 71) / 108)
          : 0.16 * (1 - smooth((u + 167) / 122)) - 0.075 * smooth((u - 40) / 106)
    return base + (deck - base) * k
  }
}

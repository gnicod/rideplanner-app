import { groundColour } from './ground-colour'
import { canopyScale } from '@terrae/engine/simulation'
import { bankDrift, type MeadowSite } from '@terrae/engine/scene-kit'
import { horizonVerge } from './horizon-kit'
import { isCrossing } from '../shared/open-world/worlds/crossings'
import { isHorizon } from '../shared/open-world/worlds/horizons'
import { isLatitude } from '../shared/open-world/worlds/latitudes'
import { latitudeVerge } from './latitude-kit'
import { isSouthern } from '../shared/open-world/worlds/southern'
import { journeyVerge } from './journey-kit'
import { frontierGround } from './frontier-ground'
import { highlandRoadside } from './highland-kits'
import { FRONTIER_RANGES } from './frontier-ranges'
import { frontierClearing, frontierTile, frontierVerge } from './frontier-landmarks'
import type { WorldKit } from './open-world-kits'
import type { OpenWorldApi, OpenWorldShape } from './open-world-landscape'
import { hills, ridges } from './painted-backdrop'
import { dalesRoadside, dalesKit } from './yorkshire'
import { COVE_M, terraces, vineReserve } from './catalan-coast'
import { chalainReserve, chalainTile } from './jura'
import { revermontSite } from '../shared/open-world/worlds/revermont'
import { revermontTile } from './revermont'
import { teideKit, teideRoadside } from './teide'
import { outbackKit, outbackRoadside } from './red-centre'
import { provenceKit, provenceRoadside } from './valensole'
import { alpineKit, alpineRoadside } from './aiguilles'
import { expeditionTile, FUJI } from './expedition-landmarks'
import { tangentAt } from '@terrae/engine/simulation'

interface Country {
  base?: number
  grass: string[]
  stone: string
  far: string
  trees: OpenWorldShape[]
  ink: string[]
  density: number
  farmhouse: OpenWorldShape
  boundary?: 'rail' | 'stonewall'
  animal?: 'montbeliarde' | 'sheep'
}

const countries: Record<string, Country> = {
  ardennaise: {
    base: 120, grass: ['#648442', '#82a14e', '#769446'], stone: '#606169', far: '#456958',
    trees: ['beech', 'oak', 'fir', 'silver-fir'], ink: ['#28503a', '#4f7435', '#669241'],
    density: 510, farmhouse: 'cottage', animal: 'sheep', boundary: 'stonewall',
  },
  flandrienne: {
    base: 10, grass: ['#a7bd4d', '#dbb846', '#91b658', '#e5cc5b'], stone: '#887569', far: '#758e57',
    trees: ['poplar', 'ash', 'oak'], ink: ['#608b3c', '#446928', '#7f9f38'],
    density: 75, farmhouse: 'barn', animal: 'montbeliarde', boundary: 'rail',
  },
  ardennes: {
    base: 115, grass: ['#819643', '#739343', '#65924a'], stone: '#827a70', far: '#427067',
    trees: ['beech', 'oak', 'fir', 'fir'], ink: ['#295942', '#497936', '#608536'],
    density: 510, farmhouse: 'cottage', animal: 'sheep', boundary: 'stonewall',
  },
  norway: {
    base: 0, grass: ['#638347', '#74964e', '#548154'], stone: '#687681', far: '#455e79',
    trees: ['fir', 'silver-fir', 'fir'], ink: ['#25534d', '#43724c', '#639454'],
    density: 295, farmhouse: 'barn', animal: 'sheep', boundary: 'rail',
  },
  iceland: {
    base: 0, grass: ['#778441', '#969d46', '#596339'], stone: '#464455', far: '#566080',
    trees: ['heath', 'boulder'], ink: ['#515349', '#474651', '#808238'],
    density: 145, farmhouse: 'cottage', animal: 'sheep',
  },
  tuscany: {
    base: 205, grass: ['#d3af54', '#adc055', '#dabb68', '#879438'], stone: '#ac8059', far: '#828450',
    trees: ['olive', 'holm-oak', 'parasol'], ink: ['#587031', '#82914b', '#607940'],
    density: 115, farmhouse: 'casa-red', boundary: 'stonewall',
  },
  rockies: {
    base: 1310, grass: ['#589467', '#638a53', '#749a56'], stone: '#898992', far: '#416879',
    trees: ['silver-fir', 'fir', 'pine'], ink: ['#204e49', '#245b51', '#396d55'],
    density: 385, farmhouse: 'chalet', boundary: 'rail',
  },
  utah: {
    base: 1190, grass: ['#d5905e', '#cd7751', '#e7aa6c'], stone: '#aa503a', far: '#b56555',
    trees: ['garrigue', 'boulder'], ink: ['#92935f', '#9c593c', '#b67246'],
    density: 120, farmhouse: 'field-barn',
  },
  japan: {
    grass: ['#71a251', '#91b555', '#5f9046'], stone: '#7c796d', far: '#537776',
    trees: ['beech', 'fir', 'pine'], ink: ['#396c51', '#396849', '#598638'],
    density: 410, farmhouse: 'cottage', boundary: 'rail',
  },
  dolomites: {
    grass: ['#799448', '#97a444', '#58864f'], stone: '#c4a793', far: '#8e7780',
    trees: ['larch', 'fir', 'larch'], ink: ['#b07323', '#e09526', '#667b37'],
    density: 365, farmhouse: 'chalet', animal: 'montbeliarde', boundary: 'rail',
  },
  atlantic: {
    grass: ['#96b34f', '#699844', '#789448'], stone: '#dfd4b8', far: '#46857b',
    trees: ['ash', 'oak', 'beech'], ink: ['#39704a','#568345','#798b34'],
    density: 180, farmhouse: 'cottage', animal: 'sheep', boundary: 'stonewall',
  },
  pyrenees: {
    grass: ['#67894c', '#839746', '#57814c'], stone: '#948779', far: '#536987',
    trees: ['silver-fir', 'fir', 'beech'], ink: ['#245946', '#35664a', '#648038'],
    density: 440, farmhouse: 'field-barn', animal: 'sheep', boundary: 'stonewall',
  },
  cappadocia: {
    grass: ['#dca661', '#e3b976', '#c28054'], stone: '#d29268', far: '#a36761',
    trees: ['poplar', 'olive'], ink: ['#637e33', '#829543', '#79914b'],
    density: 93, farmhouse: 'casa-tall',
  },
  jura: {
    grass: ['#62783d', '#808c42', '#61723e'], stone: '#cfb99a', far: '#568578',
    trees: ['fir', 'fir', 'beech'], ink: ['#286651', '#417344', '#5b853e'],
    density: 595, farmhouse: 'barn', animal: 'montbeliarde', boundary: 'rail',
  },
  alps: {
    grass: ['#5b8141', '#6a9850', '#869542'], stone: '#948b86', far: '#6f83a0',
    trees: ['fir', 'larch', 'fir'], ink: ['#31594b', '#496837', '#647f31'],
    density: 480, farmhouse: 'chalet', animal: 'montbeliarde', boundary: 'rail',
  },
  catalunya: {
    grass: ['#768b42'], stone: '#d4aa7f', far: '#60758c',
    trees: ['parasol', 'holm-oak', 'olive'], ink: ['#688632', '#809c40', '#537233'],
    density: 0, farmhouse: 'casa-red', boundary: 'stonewall',
  },
}

const pick = <T,>(values: T[], rand: () => number) => values[Math.floor(rand() * values.length)]
const patch = (x: number, z: number) => Math.sin(x / 177 + z / 115) + Math.cos(x / 89 - z / 149)

function countryKit(id: string): WorldKit {
  const c = countries[id]
  const fjord = id === 'norway'
  const rockies = id === 'rockies'
  const ranges = FRONTIER_RANGES[id]
  const alpine = fjord || rockies || id === 'alps' || id === 'dolomites' || id === 'pyrenees'
  const japan = id === 'japan'
  const atlantic = id === 'atlantic'
  const jura = id === 'jura'
  return {
    tarmac: id === 'tuscany' ? '#c1ab90' : ranges ? '#545572' : '#65606a',
    sea: jura || japan || atlantic || fjord || rockies || id === 'iceland',
    waterClass: jura || japan || rockies || fjord ? 'glacial-turquoise' : 'sea',
    fineWater: fjord ? [{ x0: -3990, x1: -2000, z0: 1580, z1: 2230 }] : undefined,
    lakeBounds: rockies ? { x0: -5500, x1: 4900, z0: 1750, z1: 4050 } : japan ? { x0: -5250, x1: -550, z0: 1960, z1: 4050 } : jura ? { x0: -2900, x1: 3400, z0: 990, z1: 3990 } : undefined,
    ground(x, z, y, slope, w, out) {
      if (ranges) return frontierGround(id, x, z, y, slope, w.def.waterLevel ?? 0, out)
      const field = Math.floor((x + z * 0.52) / 182) + 5 * Math.floor((z - x * 0.41) / 123)
      const zone = Math.abs(field) % c.grass.length
      if (jura && x > -965 && x < -775 && z > 500 && z < 723) out.copy(groundColour(patch(x, z) > 0.4 ? '#506e3b' : '#718342'))
      else if (jura && Math.hypot(x - 301, z + 3350) < 21) out.copy(groundColour('#c6b388'))
      else if (jura && y < 498) out.copy(groundColour('#b6b18a'))
      else if (jura && revermontSite(x, z) === 'chalon') {
        const band = Math.floor((z - .17*x) / 8) % 3
        out.copy(groundColour(slope > .38 ? band ? '#e2cbaa' : '#bea686' : ['#869345','#7d8a44','#959945'][zone]))
      } else if (jura && revermontSite(x, z) === 'salins') {
        const face = slope > .66 + .14 * Math.sin(z/31 + x/19)
        out.copy(groundColour(face ? '#baaa91' : patch(x,z) > .3 ? '#739049' : '#668147'))
      } else if (jura && chalainReserve(x, z)) {
        const canopy = Math.sin(x / 78 - z / 44) + patch(x, z)
        out.copy(groundColour(canopy < -0.65 ? '#6d8039' : '#829343'))
      } else if (alpine && y > 1720 + patch(x, z) * 28) out.copy(groundColour('#e5e9f2'))
      else if (slope > 0.4 || (alpine && y > 1580)) out.copy(groundColour(c.stone))
      else out.copy(groundColour(c.grass[zone]))
      const shade = Math.max(0, patch(x, z)) * canopyScale(x, z)
      out.multiplyScalar(0.91 - .13 * shade + .058 * Math.sin(x / 19 + z / 32))
    },
    scatter(x0, z0, size, { prop, rand, H, w }) {
      frontierTile(x0, z0, size, { prop, rand, H, w })
      expeditionTile(x0, z0, size, { prop, rand, H, w })
      if (jura) {
        chalainTile(x0, z0, size, { prop, rand, H, w })
        revermontTile(x0, z0, size, { prop, H, w })
      }
      for (let i = 0; i < c.density; i++) {
        const x = x0 + rand() * size
        const z = z0 + rand() * size
        if (w.roadNear(x, z).d < 35 || (jura && (chalainReserve(x, z) || revermontSite(x, z)))) continue
        const y = H(x, z)
        if (y < (w.def.waterLevel ?? 0) + 2) continue
        if ((atlantic && z > 1900) || (japan && z > 1990 && x < -800)) continue
        const rock = alpine && y > (fjord ? 490 : 1540)
        if (ranges && !rock && (Math.abs(H(x + 4, z) - y) > 2.8 || Math.abs(H(x, z + 4) - y) > 2.8)) continue
        if ((fjord || rockies) && z > 1600 && y < (w.def.waterLevel ?? 0) + 10) continue
        if (!rock && patch(x, z) < -0.75) continue
        const k = 0.84 + rand() * 0.82
        if (rock) {
          const r = 1.4 + rand() ** 2 * 6
          prop('boulder', x, y - 0.5, z, r, r * (0.32 + rand()), r, c.stone, rand() * 6)
        } else {
          prop(pick(c.trees, rand), x, y - 0.42, z, k, k * canopyScale(x, z), k, pick(c.ink, rand), rand() * 6)
        }
      }
      if (jura) {
        for (let i = 0; i < 7; i++) {
          const x = x0 + rand() * size
          const z = z0 + rand() * size
          if (z > 1690 && H(x, z) < 487 && Math.abs(x - 80) > 400 && Math.abs(x - 1190) > 620) prop('sailboat', x, 495, z, 1.4, 1.4, 1.4, '#ffffff', rand() * 6)
        }
      }
    },
    place(p, { prop, H, foundation, w }) {
      const r = Number(p.scale ?? 1)
      const shape = p.kind as OpenWorldShape
      const yaw = Number(p.yaw ?? 0)
      if (shape === 'etretat' || shape === 'faro') {
        prop(shape, p.x, shape === 'faro' ? H(p.x, p.z) - 0.5 : 0, p.z, r, r, r, '#ffffff', yaw)
        return
      }
      if (shape === 'jura-bluff' || shape === 'pontoon') {
        prop(shape, p.x, w.def.waterLevel!, p.z, r, r, r, '#ffffff', yaw)
        return
      }
      if (p.climbLandmark) {
        // The masonry extends below the pivot to meet the downhill side.
        prop(shape, p.x, H(p.x, p.z), p.z, r, r, r, '#ffffff', yaw)
        return
      }
      if (shape === 'stone-abbey' || shape === 'windmill' || shape === 'hayloft' || shape === 'comtois' || shape === 'fort-belin' || shape === 'fort-saint-andre') {
        prop(shape, p.x, H(p.x, p.z) - 0.35, p.z, r, r, r, '#ffffff', yaw)
        return
      }
      const y = shape === 'monastery' ? H(p.x, p.z) - 1 : foundation(shape, p.x, p.z, r, yaw) - 8
      const height = shape === 'mesa' ? r * 2.4 : shape === 'snowrange' ? r * 0.63 : r
      prop(shape, p.x, y, p.z, r, height, r, '#ffffff', yaw)
    },
    backdropBase: c.base ?? (japan ? 830 : atlantic ? 0 : id === 'cappadocia' ? 970 : id === 'pyrenees' ? 925 : alpine ? 1190 : jura ? 480 : 490),
    backdrop: id === 'ardennaise' || id === 'flandrienne' ? [
      { r: 8800, colour: c.far, haze: 0.34, height: a => id === 'ardennaise' ? hills(a, 190, 335, 11, 6) : hills(a, 45, 98, 9, 4) },
    ] : ranges ?? (japan ? FUJI : atlantic ? [{ r: 9300, colour: c.far, haze: 0.4, height: a => Math.max(0, -Math.sin(a)) * hills(a, 250, 670, 17, 7) }] : [
      { r: 17000, colour: '#6e86b4', haze: 0.34, height: a => ridges(a, alpine ? 2600 : 930, alpine ? 2650 : 1300, 14, 53), snow: alpine ? 3380 : undefined },
      { r: 8500, colour: c.far, haze: 0.22, height: a => hills(a, alpine ? 740 : 240, alpine ? 1250 : 530, 13, 9) },
    ]),
  }
}

export const COUNTRY_KITS = {
  ...Object.fromEntries(Object.keys(countries).filter(k => k !== 'catalunya').map(k => [k, countryKit(k)])),
  canaries: teideKit,
  outback: outbackKit,
  provence: provenceKit,
  dales: dalesKit,
  alps: alpineKit,
}

// Revisit a road from any direction and the same groves, farms and grazing
// animals are still there. Keep each sample owned by exactly one tile.
export function roadsides(x0: number, z0: number, size: number, { w, prop, rand, H }: OpenWorldApi, sites?: MeadowSite[]) {
  const id = w.def.id
  if (isCrossing(id)) return
  if (isHorizon(id)) return horizonVerge(id,x0,z0,size,{ w, prop, rand, H })
  if (isLatitude(id)) return latitudeVerge(id,x0,z0,size,{ w, prop, rand, H })
  if (isSouthern(id)) return journeyVerge(x0, z0, size, { w, prop, rand, H })
  if (id === 'asturias' || id === 'china' || id === 'mexico') return highlandRoadside(x0, z0, size, { w, prop, rand, H })
  if (id === 'canaries') return teideRoadside(x0, z0, size, { w, prop, rand, H })
  if (id === 'outback') return outbackRoadside(x0, z0, size, { w, prop, rand, H })
  if (id === 'provence') return provenceRoadside(x0, z0, size, { w, prop, rand, H })
  if (id === 'alps') return alpineRoadside(x0, z0, size, { w, prop, rand, H }, sites)
  if (id === 'dales') return dalesRoadside(x0, z0, size, { w, prop, rand, H })
  const c = countries[id]
  const coast = id === 'catalunya'
  if (coast) terraces(x0, z0, size, { w, prop, rand, H })
  const dry = id === 'cappadocia' || id === 'utah'
  const frontier = !!FRONTIER_RANGES[id]
  for (const { track: t, def } of w.roads.values()) {
    for (let i = 2; i < t.n - 2; i += 2) {
      const x = t.x[i]
      const z = t.z[i]
      if (x < x0 || z < z0 || x >= x0 + size || z >= z0 + size) continue
      const [tx, tz] = tangentAt(t, t.s[i])
      const yaw = Math.atan2(-tz, tx)
      const grade = Math.atan2(t.y[i + 1] - t.y[i - 1], 8)
      const harbour = coast && def.id === 'corniche' && x > 970 && x < 2350
      const cliff = coast && def.id === 'corniche' && x > -6700 && x < -3700
      if (cliff && Math.abs(t.s[i] - COVE_M) < 14) continue
      const clearing = frontier && frontierClearing(id, def.id, t.s[i])
      const lake = id === 'jura' && def.id === 'valley' && x > -1650 && x < 1980
      const village = !harbour && !cliff &&
        w.def.stops.some(p => !p.viewpoint && Math.hypot(p.x - x, p.z - z) < (lake ? 74 : 125))
      const side = i % 4 === 0 ? 1 : -1
      const at = (offset: number, along = 0) => {
        const px = x - tz * offset + tx * along
        const pz = z + tx * offset + tz * along
        return { x: px, z: pz, y: H(px, pz) }
      }
      const clear = (p: { x: number; z: number; y: number }, d: number) =>
        p.y > (w.def.waterLevel ?? 0) + 0.6 && w.roadNear(p.x, p.z).d > d
      // The final wall in Siena and the uphill street in Québec are
      // enclosed by buildings. Step the foundations up the street and
      // leave room on the inside of tight bends for spectators.
      const town = def.id === 'caterina' && t.s[i] >= 100 || def.id === 'montagne' ||
        def.id === 'cauberg' && t.s[i] < 235 || def.id === 'poggio' && Math.abs(t.s[i] - 3700) < 225
      if (town) {
        const italy = def.id === 'caterina'
        if (i % 6 === 0) for (const sign of [-1, 1]) {
          const index = i / 6 + (sign < 0 ? 1 : 0)
          const p = at(sign * 12)
          const face = yaw + (sign < 0 ? Math.PI : 0)
          const a = at(sign * 12, -8), b = at(sign * 12, 8)
          if (!clear(p, 10.3) || !clear(a, 9.6) || !clear(b, 9.6) || Math.abs(a.y - b.y) > 3.8) continue
          // Skip the inside lot when two neighbours would intersect.
          const prev = at(sign * 12, -12)
          if (w.roadNear(prev.x, prev.z).d < 10.5) continue
          const kind = italy ? (['casa-tall', 'casa-red', 'casa', 'casa-tall'] as const)[index % 4]
            : (['casa-blue', 'casa', 'casa-red'] as const)[index % 3]
          const paint = italy ? ['#efb487', '#ffddaa', '#d9997b', '#f4c796', '#ffe1c1']
            : ['#d2dbe4', '#faf1df', '#c88d77', '#e7dabf']
          prop(kind, p.x, Math.min(t.y[i], p.y) - .36, p.z,
            italy ? 1.17 : .97, .96 + .13 * (index % 3), 1.05, paint[index % paint.length], face)
          if (index % 2 === 0) {
            const lamp = at(sign * 5.7, 5)
            if (clear(lamp, 5)) prop('lamp', lamp.x, lamp.y - .15, lamp.z, .84, .89, .84, '#ffffff', face)
          }
        }
        continue
      }
      if (frontier && !village) {
        frontierVerge(id, def.id, i, yaw, at, clear, prop, rand, clearing)
      }
      if (id === 'japan' && (def.id === 'south' || def.id === 'grove')) {
        const p = at(side * (10.4 + rand() * 3))
        if (clear(p, 10) && Math.hypot(p.x + 3390, p.z - 1976) > 14 && (side < 0 || i % 12 === 0)) {
          const k = 0.91 + rand() * 0.38
          prop('beech', p.x, p.y - 0.28, p.z, k, k, k, pick(['#ee89a4', '#ffb9ca', '#ffc8c4'], rand), yaw)
        }
        continue
      }
      if (id === 'atlantic' && def.id === 'south' && side > 0) continue
      if (harbour) {
        const p = at(-5.3)
        if (i % 22 === 0) prop('bench', p.x, t.y[i] + 0.09, p.z, 1, 1, 1, '#ffffff', yaw + Math.PI)
        else if (i % 6 === 0 && i % 14 !== 0) {
          prop('walker', p.x, t.y[i] + 0.09, p.z, 1, 1, 1, pick(['#ee6d35', '#f7be31', '#42a2cc'], rand), yaw + rand() * 3)
          const b = at(-6.9, 1.3)
          prop('umbrella', b.x, t.y[i], b.z, 0.91, 1, 0.91, rand() < 0.5 ? '#d93741' : '#3586bf', yaw)
        }
        continue
      }

      // Tufts, flowering verges, dry scree. Keep the 4.1 m paved shoulder clear.
      if (sites && !village && !cliff && (id === 'jura' || coast)) {
        bankDrift(sites, t.s[i], side, coast ? '#e57754' : '#cbb2e6', at, clear)
      }
      const tufts = frontier ? 1 : 3
      for (let j = 0; j < tufts; j++) {
        const p = at(side * (5.9 + rand() * 3.8), rand() * 7 - 3.5)
        if (!clear(p, 5.4)) continue
        const k = 0.55 + rand() * 0.69
        if (dry && j === 0) {
          prop('scree', p.x, p.y, p.z, k, 0.72 * k, k, c.stone, rand() * 6)
        } else {
          const flowers = !dry && j === 1 && rand() < 0.45
          const ink = flowers ? pick(['#f26144', '#fff2cd', '#9781e6'], rand) : dry ? '#e5b34e' : '#93aa3d'
          prop(flowers ? 'wildflowers' : 'meadow', p.x, p.y, p.z, k, k, k, ink, rand() * 6)
        }
      }
      if (cliff || coast && vineReserve(x, z) || id === 'jura' && revermontSite(x, z)) continue
      // Irregular low drifts on both sides, with open ground between them.
      const brush = frontier ? 1 : dry ? 6 : 3
      const tint = id === 'utah' ? '#9a894d' : coast ? '#7a8a32' : '#78923a'
      for (let j = 0; j < brush; j++) {
        const a = at((j % 2 ? side : -side) * (6.2 + rand() * 16), rand() * 8 - 4)
        const k = 0.6 + rand() * 1.35
        if (!village && clear(a, 4.6 + k) && (dry || patch(a.x, a.z) > -1)) {
          prop('heath', a.x, a.y - 0.12, a.z, k, k, k, tint, rand() * 6)
        }
      }
      if (id === 'jura' && chalainReserve(x, z)) continue
      if (id === 'jura' && def.id === 'pass' && t.s[i] < 1600) {
        // A tunnel of silver firs, broken at the meadow and the lookout.
        const s = t.s[i]
        if (s > 750 && s < 870) continue
        for (const sign of [-1, 1]) {
          if (sign === 1 && (s < 270 || (s > 565 && s < 700))) continue
          for (let j = 0; j < 3; j++) {
            const p = at(sign * (11 + j * 10 + rand() * 6), rand() * 7 - 3.5)
            const k = 0.77 + rand() * 0.56
            if (!clear(p, 5 + k * 5.8)) continue
            const shape = j === 0 && i % 6 === 0 ? 'silver-fir' : 'fir'
            prop(shape, p.x, p.y - 0.55, p.z, k, k * (0.95 + rand() * 0.38), k, pick(c.ink, rand), rand() * 6)
          }
        }
        if (i % 6 === 0) {
          const rock = at(-9 - rand() * 4)
          if (clear(rock, 8)) prop('boulder', rock.x, rock.y - 0.25, rock.z, 2.4, 1.8, 2, '#998f74', yaw)
        }
        continue
      }
      const field = Math.floor(i / 48)
      const edge = lake ? 1 : clearing ? -1 : field % 2 ? -1 : 1
      if (c.boundary && !village && (lake || clearing || (field % 4 !== 0 && i % 48 > 2))) {
        const p = at(edge * 6.4)
        if (clear(p, 5.6) && clear(at(edge * 6.4, -4), 5.4) && clear(at(edge * 6.4, 4), 5.4)) {
          prop(c.boundary, p.x, p.y - 0.1, p.z, c.boundary === 'rail' ? 1.02 : 0.827, 1, 1, c.stone, yaw, grade)
        }
      }
      if (clearing) continue
      if (village) {
        const face = yaw + (side < 0 ? Math.PI : 0)
        const p = at(side * 13.8)
        if ((!lake || side < 0) && rand() < 0.68 && clear(p, 12) && Math.abs(p.y - t.y[i]) < 2.4) {
          const home = coast ? pick(['casa-red', 'casa-blue', 'casa'] as const, rand)
            : lake || (id === 'alps' && i % 6 === 0) ? 'chalet' : c.farmhouse
          prop(home, p.x, p.y - 0.38, p.z, 1.06, 0.92 + rand() * 0.27, 1, '#fff3d8', face)
        }
        const b = at(side * 6.8)
        if (clear(b, 6.2) && i % 14 === 0) {
          prop('stall', b.x, b.y, b.z, 1, 1, 1, pick(['#c54434', '#248fa3', '#f3a133'], rand), face, grade * side)
          const visitor = at(side * 5.14, 1.2)
          if (clear(visitor, 4.95)) prop('walker', visitor.x, visitor.y, visitor.z, 1, 1, 1, '#21719a', yaw)
        }
      } else if (i % 52 === 0 && !dry && !lake && id !== 'iceland') {
        const p = at(edge * (42 + rand() * 27))
        if (clear(p, 14) && [0, Math.PI / 2, Math.PI, -Math.PI / 2].every(a =>
          Math.abs(H(p.x + 7 * Math.cos(a), p.z + 7 * Math.sin(a)) - p.y) < 1.3)) {
          prop(c.farmhouse, p.x, p.y - 0.48, p.z, 1.18, 1.16, 1.18, '#ffe4ba', yaw + (edge < 0 ? Math.PI : 0))
          if (c.animal) {
            for (let j = 0; j < 6; j++) {
              const a = at(edge * (10 + rand() * 16), rand() * 23 - 11)
              if (clear(a, 7) && Math.abs(H(a.x + 1, a.z) - H(a.x - 1, a.z)) < 0.38 &&
                Math.abs(H(a.x, a.z + 1) - H(a.x, a.z - 1)) < 0.38) prop(c.animal, a.x, a.y, a.z, 1.22, 1.22, 1.22, '#ffffff', rand() * 6)
            }
          }
        }
      }

      if (!village && id === 'tuscany' && (def.id === 'south' || def.id === 'pass') && field % 4 !== 0) {
        for (const sign of [-1, 1]) {
          if (sign < 0 && x > -2950 && x < -2660 && def.id === 'south') continue
          const p = at(sign * 8.6)
          if (clear(p, 8) && (i % 6 || field % 5 > 1)) {
            const k = .74 + .44 * rand()
            prop('cypress', p.x, p.y - .28, p.z, k, k * 1.07, k, i % 4 ? '#344f2d' : '#486034', yaw + rand() * 6)
          }
        }
        continue
      }
      if (id === 'flandrienne' && !village) {
        // Long, one-sided rows of poplars separate the open fields.
        if (field % 3 === 0 && side > 0) {
          const p = at(field % 2 ? 8 : -8)
          if (clear(p, 7)) prop('poplar', p.x, p.y - .25, p.z, .85, 1.1 + .2 * rand(), .85, pick(c.ink, rand), yaw)
        }
        continue
      }
      if (id === 'ardennaise' && def.elevationsM && !village) {
        const p = at(-side * (7.5 + 3 * rand()))
        if (clear(p, 7)) prop(pick(c.trees, rand), p.x, p.y - .25, p.z, 1.1, 1.25, 1.1, pick(c.ink, rand), yaw)
      }
      if (id === 'iceland' || id === 'utah') continue
      if (def.id === 'south' && side > 0 && (id === 'norway' || id === 'rockies')) continue
      if (village ? i % 6 === 0 : rand() < (dry ? 0.33 : 0.78)) {
        const p = at((lake ? -1 : village ? -side : side) * (village ? 9 : 11 + rand() * 17))
        if (clear(p, 8.6) && (!frontier || Math.abs(H(p.x + 3, p.z) - p.y) + Math.abs(H(p.x, p.z + 3) - p.y) < 2.9)) {
          const k = 0.78 + rand() * 0.62
          prop(pick(c.trees, rand), p.x, p.y - 0.22, p.z, k, k, k, pick(c.ink, rand), yaw + rand() * 6)
        }
      }
    }
  }
}

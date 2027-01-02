import { timberFinish } from './timber'
import { RidgeCover } from './ridge-cover'
import { branchTile } from './branch-tile'
import { galleryShift } from '../../portet-profile'
import { balconyColours, cafeFront, cafeTable } from './village-frontages'
import { stageStands } from './stage-stands'
import { bankProfile, bankFeature, roadCut } from './stage-outcrop'
import { stageFlora, standColours } from './stage-flora'
import { finishMeadow } from './finish-meadow'
import { villageSite } from './village-site'
import { stageWindow } from './stage-window'
import { stageRange, foothillRange, distantRange, glacialRange, outlooks } from './stage-range'
import { markWindows } from './village-glass'
import { markFinishes } from './village-finishes'
import { detailedBuilding, hasJoinery } from './architecture'
import { groveModel, vergePlant } from './grove-model'
import { canopyPair, paintCrown, tintStand, weatherSpruce } from './canopy-light'
import { StageBox } from '../../stage-box'
import { clipBatch, clipRibbon, indexStageModel } from './tour-visibility'
import { champsElysees } from './champs-elysees'
import { parisCircuit } from './paris-circuit'
import { parisQuay } from './paris-quay'
import { tourClimbs } from './tour-climbs'
import { localSupporters } from './tour-supporters'
import { tourCorridor } from './tour-passage'
import { mountainCrossing } from './mountain-crossings'
import { gorge } from './navacelles'
import { stageCrossings } from './stage-crossings'
import { approachDistrict } from './stage-districts'
import { stagePlace, pavedSquare } from './stage-places'
import { approachPlan, sightStation } from './stage-approaches'
import { frenchStreets } from './french-streets'
import { SURFACES } from '@terrae/engine/simulation'
import { pavingIndex, tourRoadside, supporter, pennants, type RoadsideProp } from './tour-roadside'
import { tourFields } from './tour-fields'
import { tourSites } from './tour-sites'
import { backSlopeDepth, paintHillsides, shadeValleys } from './hillside-paint'
import { landscapeStyle, type LANDSCAPES } from './landscape-style'
import { regionalModel } from './regional-models'
import { farTree, treeModel } from './tree-models'
import { landmarkModel, type Landmark } from './landmark-models'
import { canopyScale } from '@terrae/engine/simulation'
import * as THREE from 'three'
import { PlacementGroup } from './placement-group'
import { countrySites } from '@terrae/engine/scene-kit'
import { rangeAir } from '@terrae/engine/scene-kit'
import { mountainLight } from '@terrae/engine/scene-kit'
import { RouteIndex } from '@terrae/engine/simulation'
import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'
import type { Season } from '@terrae/engine/simulation'
import { countrySection } from '@terrae/engine/simulation'
import { roadHeight } from '@terrae/engine/scene-kit'
import { addRoadStrips, newBuf, stripMesh } from '@terrae/engine/scene-kit'
import type { Meadow, MeadowSite } from '@terrae/engine/scene-kit'
import { coastalMirror, coastalTerrainLod, frontage } from './coastal-detail'
import { grazingGroups } from './kangaroos'
import { alpineFan, crowdProximity } from './alpine-fans'
import { soaringBirds } from './soaring-birds'
import { pavingModel, pavingStones } from './paving-stones'
import { groundContacts } from './ground-contacts'
import { villageLife } from './village-life'
import { rideModel } from './world-model'
import { treeCoverage } from '@terrae/engine/scene-kit'
import { makeToon, seeded, tintWhiteOnly, vnoise } from '@terrae/engine/scene-kit'
import { withCloudShadow } from '@terrae/engine/scene-kit'
import { chippedStone, heroMaterial, roadsideStone } from './hero-material'
import type { SharedMats } from '@terrae/engine/scene-kit'

const PALETTE = {
  spring: ['#9bb955', '#558a3c', '#ffddd6', '#fff4af'],
  summer: ['#c4b46c', '#4b7f3e', '#86a845', '#ec7853'],
  autumn: ['#c28240', '#7b572e', '#e3762c', '#ffc350'],
  winter: ['#d4dedf', '#385868', '#a8b8ba', '#e8eeee'],
}

const SEEDS = { coast: 893, massif: 932, jura: 1517, outback: 8631, dales: 5773 }
const STAGE_REGIONS = {
  chalain: 'jura', herisson: 'jura', clairvaux: 'jura', sapins: 'jura', faucille: 'jura',
  maresme: 'coast', tossa: 'coast', montseny: 'massif', garraf: 'coast', montserrat: 'massif',
  // Biome rides (the concept frames' hero landforms): Dolomites, high Alps, Red Centre, Jura cirque, Catalan cingles
  gardena: 'jura', galibier: 'jura', uluru: 'outback', baume: 'jura', cingles: 'massif',
} as const
export type StageStyle = keyof typeof STAGE_REGIONS
type City = 'paris' | 'roma' | 'madrid' | 'milano' | 'toulouse'
type Region = keyof typeof SEEDS | StageStyle
export type ScenicStyle = Region | { region: Region | City; parisCircuit?: true; biome: keyof typeof LANDSCAPES | 'city'; landmark: Extract<Landmark, `gt-${string}`> }

function regionalPalette(style: ScenicStyle, season: Season) {
  const base = PALETTE[season]
  if (style === 'outback')
    return [{ spring: '#cb7749', summer: '#bd6941', autumn: '#bc6339', winter: '#b98354' }[season], '#57643e', '#828642', '#cda34a']
  if (style === 'jura')
    return [{ spring: '#9abd62', summer: '#94bd55', autumn: '#c19b55', winter: '#e4eef6' }[season], '#2d6542', '#4f8a50', base[3]]
  if (style === 'dales')
    return [
      { spring: '#728847', summer: '#7d8c46', autumn: '#94874d', winter: '#869978' }[season],
      '#435b2a',
      season === 'autumn' ? '#bb6934' : '#679143',
      '#9974a7',
    ]
  if (style === 'coast') return [base[0], '#65772c', '#9caa38', base[3]]
  return base
}

type Shape =
  | RoadsideProp
  | 'palm'
  | 'margallo'
  | 'xiringuito'
  | 'walker'
  | 'llaut'
  | 'rockcut'
  | 'garrigue-far'
  | 'parasol-far'
  | 'scree'
  | 'chalet'
  | 'sheep'
  | 'roe'
  | 'fawn'
  | 'gorse'
  | 'fell-wall'
  | 'field-gate'
  | 'cottage'
  | 'gum'
  | 'ghost-gum-far'
  | 'spinifex'
  | 'saltbush'
  | 'ironstone'
  | 'red-dome'
  | 'sandstone-rim'
  | 'arch'
  | 'beech'
  | 'broadleaf'
  | 'oak-far'
  | 'jura-spruce-far'
  | 'alloy'
  | 'drum'
  | 'box'
  | 'rock'
  | 'cypress'
  | 'parapet'
  | 'parasol'
  | 'spruce'
  | 'crag'
  | 'aiguilles'
  | 'arolla'
  | 'jura-spruce'
  | 'wind-larch'
  | 'dwarf-pine'
  | 'gneiss'
  | 'snowrange'
  | 'escarpment'
  | 'falaise'
  | 'cingles'
  | 'monolith'
  | 'mesa'
  | 'towers'
  | 'boulder'
  | 'blooms'
  | 'beacon'
  | 'roof'
  | 'sloop'
  | 'casa_torre'
  | 'locanda'
  | 'barn'
  | 'cow'
  | 'house'
  | 'boat'
  | 'tower'
  | 'tuft'
  | 'shrub'
  | 'garrigue'
  | 'olive'
  | 'holm-oak'
  | 'fir'
  | 'poplar'
  | 'hedge'
interface Prop {
  matrix: THREE.Matrix4
  colour: string | number
  shade: number
}

// Continue the visual world through a bend in both directions. Keep the
// rider's Track immutable so results and resistance stop at the actual line.
const RUNOUT = 960
const OFFSETS = [
  -4600, -2400, -1450, -990, -600, -400, -260, -150, -85, -44, -22, -12, -7, -5, 0, 5, 7, 12, 22, 44, 85, 150, 260, 400, 600, 990, 1450,
  2400, 4600,
]
export function scenicBackdrop(ride: Track, lap?: number): Track {
  // One uniform step across the run-outs and the ride: indexAt assumes it (the ride is
  // sampled every 4 m; a 5 m run-out put every prop on the wrong sample)
  const step = ride.n > 1 ? ride.s[1] - ride.s[0] : 4
  const count = Math.round(RUNOUT / step)
  const n = ride.n + count * 2
  const track = { ...ride, n, total: (n - 1) * step }
  for (const axis of ['x', 'y', 'z', 's'] as const) {
    track[axis] = new Float64Array(n)
    track[axis].set(ride[axis].subarray(0, ride.n), count)
  }
  for (let i = 0; i < n; i++) track.s[i] = i * step
  for (const dir of [-1, 1]) {
    const end = dir > 0 ? ride.total : 0
    const [tx, tz] = tangentAt(ride, end)
    const edge = dir > 0 ? count + ride.n - 1 : count
    const grade = (track.y[edge] - track.y[edge - dir]) / step
    for (let j = 1; j <= count; j++) {
      const i = edge + dir * j
      const d = j * step
      if (lap && dir > 0) {
        const p = trackAt(ride, ride.total - lap + d % lap)
        track.x[i] = p.x
        track.y[i] = p.y
        track.z[i] = p.z
        continue
      }
      const angle = Math.atan2(tz, tx) * Math.exp(-d / 110) + 0.72 * Math.sin(d / 94)
      track.x[i] = track.x[i - dir] + dir * step * Math.cos(angle)
      track.z[i] = track.z[i - dir] + dir * step * Math.sin(angle)
      track.y[i] = track.y[edge] + grade * 36 * (1 - Math.exp(-d / 36)) + 6 * (1 - Math.cos(d / 98))
    }
  }
  return track
}

/** Keep the roll-out on the physical road after the timing clock stops. */
export function scenicFinishRoad(ride: Track, track: Track, lap?: number) {
  // The backdrop resamples the last partial interval onto a uniform grid.
  if (!lap) return { track, lineM: RUNOUT + (ride.n - 1) * (track.s[1] - track.s[0]) }
  // Paris draws one copy of the avenue. Resampling and merging repeated
  // passes move its station by a few metres. Project the actual finish
  // onto that straight so a rider cannot jump when wrapping onto it.
  const s = RUNOUT + ride.total - lap
  const p = trackAt(ride, ride.total)
  const a = trackAt(track, s)
  const b = trackAt(track, s + 12)
  const dx = b.x - a.x, dz = b.z - a.z
  const lengthSq = dx * dx + dz * dz
  const offset = lengthSq > 1 ? 12 * ((p.x - a.x) * dx + (p.z - a.z) * dz) / lengthSq : 0
  return { track, lineM: s + offset }
}

/** Authored corridors. Local coordinates are metres along the ridden track
 * and signed offset to its right. Beyond the verge, blend into eastbound
 * cross sections to keep distant ridges from folding back across tight bends. */
export function scenicLandscape(
  world: THREE.Group,
  ride: Track,
  setting: ScenicStyle,
  season: Season,
  mats: Pick<SharedMats, 'ourBase' | 'ourOver' | 'water'>,
  meadow?: Meadow,
  broadcast = false,
  shadowFrustum?: THREE.Frustum,
  casters?: Pick<THREE.Frustum, 'intersectsBox'>,
) {
  const region = typeof setting === 'string' ? setting : setting.region
  const city = region === 'paris' || region === 'roma' || region === 'madrid' || region === 'milano' || region === 'toulouse'
  // Keep the authored course and its landmark, but reuse the open world's
  // ground shader, tree species and masonry along the entire corridor.
  const biome = typeof setting === 'object' && setting.biome !== 'city' ? setting.biome : undefined
  const localStyle = biome && landscapeStyle(biome)
  const stage = city ? 'massif' : region
  const circuit = typeof setting === 'object' && setting.parisCircuit ? parisCircuit(ride.total) : undefined
  const track = scenicBackdrop(ride, circuit?.lap)
  const cityRoads = circuit ? new RouteIndex(ride) : undefined
  // The simulator follows the full distance, but coincident roads and
  // buildings would flicker. Keep one physical copy of each shared street.
  const hillEntry = circuit ? RUNOUT + circuit.firstPeak - circuit.climb : Infinity
  const hillExit = circuit ? RUNOUT + circuit.firstPeak + circuit.exit : Infinity
  const avenue = circuit ? RUNOUT + circuit.merge : Infinity
  const lastLap = circuit ? RUNOUT + ride.total - circuit.lap : Infinity
  const junction = (s: number, width: number) => circuit && (
    Math.abs(s - hillEntry) < width || Math.abs(s - hillExit) < width ||
    Math.abs(s - hillEntry - circuit.hillLap) < width || Math.abs(s - hillExit - circuit.hillLap) < width ||
    s >= avenue - width)
  const style = stage in STAGE_REGIONS ? STAGE_REGIONS[stage as StageStyle] : stage as keyof typeof SEEDS
  const tossa = broadcast && stage === 'tossa'
  const beach = stage === 'maresme'
  const maresme = broadcast && beach
  const limestoneCoast = stage === 'garraf'
  const ridgePass = stage === 'faucille'
  const falls = stage === 'herisson'
  const pinewood = stage === 'sapins'
  const beech = stage === 'montseny'
  const dolomites = stage === 'gardena'
  const gardena = broadcast && dolomites
  const highAlps = stage === 'galibier'
  const alpine = dolomites || highAlps
  const cirque = stage === 'baume'
  const cingles = stage === 'cingles'
  const uluru = stage === 'uluru'
  const redCentre = uluru && broadcast
  const cliffCourse = stage === 'baume' || stage === 'cingles'
  const inland = ridgePass || falls || pinewood || beech || alpine || cirque
  // Big pale boulders on the verge and the meadow (the concept frames' alpine and limestone roadsides)
  const boulders = alpine ? 1 : cirque || cingles ? 0.6 : uluru ? 0.25 : 0
  const boulderInk = dolomites ? '#d9cfbd' : highAlps ? '#b9b6b4' : uluru ? '#c45a32' : cingles ? '#d4bf98' : '#d8cfba'
  const coast = style === 'coast'
  const jura = style === 'jura'
  const outback = style === 'outback'
  const dales = style === 'dales'
  const rand = seeded(SEEDS[style] + Math.round(ride.total))
  const root = new THREE.Group()
  world.add(root)
  const village = villageLife(root)
  const toon = makeToon()
  // Satin silver on the summit cyclist remains legible in the shade.
  const metal = new THREE.MeshStandardMaterial({roughness:.36,metalness:.22,emissive:'#cbdbe1',emissiveIntensity:.24})
  const lit = withCloudShadow(toon({}, true))
  const painted = withCloudShadow(tintWhiteOnly(toon({ vertexColors: true }, true)))
  const tussocks = withCloudShadow(tintWhiteOnly(toon({ vertexColors: true, flatShading: false })))
  const land = withCloudShadow(toon({ flatShading: limestoneCoast, vertexColors: true, side: THREE.DoubleSide }))
  land.userData.paintLand = true
  const contacts = groundContacts(land, { roadLighting: false })
  let paving: THREE.MeshLambertMaterial | undefined
  rangeAir(alpine || jura || ridgePass ? mountainLight(land, track.baseAlt) : land)
  const terrainPaint = biome && paintHillsides(land, biome)
  const site = typeof setting === 'object' ? tourSites[setting.landmark] : undefined
  const branchPaint = site ? branchTile(city ? 'broadleaf' : 'needles') : undefined
  const paintLeaves = branchPaint ?? (terrainPaint || undefined)
  const { leaves, solidLeaves } = canopyPair(toon, paintLeaves, city)
  // The hero landforms keep half the distance fog: crisp painted ranges as in the concept frames, still a touch of air
  const hero = heroMaterial(toon, false, terrainPaint || undefined)
  const wood = terrainPaint && timberFinish(withCloudShadow(tintWhiteOnly(toon({ vertexColors: true }, true))), terrainPaint)
  const vergeStone = heroMaterial(toon, false, terrainPaint || undefined, true)
  const HEROES = new Set<string>(['crag', 'boulder', 'aiguilles', 'snowrange', 'escarpment', 'monolith', 'mesa', 'red-dome', 'sandstone-rim', 'towers', 'falaise', 'cingles'])
  const monument = typeof setting === 'object' ? setting.landmark : undefined
  const bankStyle = falls && bankProfile(monument)
  const stand = monument && stageFlora[monument]
  const range = alpine && monument ? stageRange(monument, season) : highAlps ? glacialRange('aiguilles', season) : undefined
  if (range) hero.flatShading = false
  const foothills = monument && foothillRange(monument, season)
  const divide = range && !foothills && monument ? distantRange(monument, season)
    : highAlps && !monument ? glacialRange('snowrange', season) : undefined
  const shapes: Record<Shape, THREE.BufferGeometry> = {
    ...(site ? {
      fan: supporter(), pennants: pennants(site.flags),
      'cafe-front': cafeFront(site),
      'cafe-tables': cafeTable(site),
      'village-paving': pavingModel(),
      'balcony-colours': balconyColours(site),
      'casa-red': rideModel('casa-red'),
      'casa-blue': rideModel('casa-blue'),
      'casa-tall': rideModel('casa-tall'),
      'horreo': rideModel('horreo'),
      'bastide': rideModel('bastide'),
      'field-barn': rideModel('field-barn'),
      'campanile': rideModel('campanile'),
      'alpage-chapel': rideModel('alpage-chapel'),
      'pot': rideModel('pot'),
      'stall': rideModel('stall'),
      'bench': rideModel('bench'),
      'umbrella': rideModel('umbrella'),
      'lamp': rideModel('lamp'),
      'rail': rideModel('rail'),
      'car': rideModel('car'),
      'van': rideModel('van'),
      'lavandin-far': rideModel('lavandin-far'),
    } : {} as Record<RoadsideProp, THREE.BufferGeometry>),
    'oak-far': farTree('oak'),
    'jura-spruce-far': farTree('jura-spruce'),
    alloy: new THREE.CylinderGeometry(.5,.5,1,10).rotateZ(Math.PI/2),
    drum: new THREE.CylinderGeometry(.5,.5,1,16),
    box: site ? new StageBox() : new THREE.BoxGeometry(),
    rock: chippedStone(),
    palm: groveModel('palm'),
    margallo: rideModel('margallo'),
    xiringuito: rideModel('xiringuito'),
    walker: site ? supporter(true) : rideModel('walker'),
    llaut: rideModel('llaut'),
    rockcut: rideModel('rockcut'),
    'garrigue-far': vergePlant('garrigue-far'),
    'parasol-far': groveModel('parasol-far', true),
    scree: bankStyle && bankStyle !== 'hedgerow'
      ? roadCut(bankStyle === 'pass')
      : ridgePass && foothills ? roadCut(monument === 'gt-colombier') : rideModel('scree'),
    chalet: rideModel('chalet'),
    sheep: rideModel('sheep'),
    roe: rideModel('roe'),
    fawn: rideModel('fawn'),
    gorse: rideModel('gorse'),
    'fell-wall': rideModel('fell-wall'),
    'field-gate': rideModel('field-gate'),
    cottage: rideModel('cottage'),
    gum: rideModel('ghost-gum'),
    'ghost-gum-far': rideModel('ghost-gum-far'),
    spinifex: rideModel('spinifex'),
    saltbush: rideModel('saltbush'),
    ironstone: rideModel('ironstone'),
    'red-dome': rideModel('red-dome'),
    'sandstone-rim': rideModel('sandstone-rim'),
    arch: rideModel('arch'),
    beech: groveModel('beech', true),
    broadleaf: groveModel('broadleaf', true),
    parapet: rideModel('parapet'),
    parasol: groveModel('parasol', true),
    spruce: groveModel('spruce', true),
    beacon: rideModel('beacon'),
    blooms: groveModel('blooms'),
    crag: monument === 'gt-portet' ? roadCut(true) : rideModel('crag'),
    barn: rideModel('barn'),
    cow: rideModel('montbeliarde'),
    house: rideModel('house'),
    boat: rideModel('boat'),
    tower: rideModel('tower'),
    tuft: rideModel('tuft'),
    aiguilles: highAlps && range ? range.geometry : rideModel('aiguilles'),
    arolla: groveModel('arolla', true),
    'jura-spruce': groveModel('jura-spruce', true),
    'wind-larch': groveModel('wind-larch', true),
    'dwarf-pine': groveModel('dwarf-pine'),
    gneiss: rideModel('gneiss'),
    snowrange: foothills?.geometry ?? divide?.geometry ?? rideModel('snowrange'),
    escarpment: rideModel('escarpment'),
    falaise: rideModel('falaise'),
    cingles: rideModel('cingles'),
    monolith: rideModel('monolith'),
    mesa: rideModel('mesa'),
    towers: dolomites && range ? range.geometry : rideModel('towers'),
    boulder: rideModel('boulder'),
    shrub: vergePlant('shrub'),
    garrigue: vergePlant('garrigue'),
    cypress: groveModel('cypress', true),
    olive: groveModel('olive', true),
    'holm-oak': groveModel('holm-oak', true),
    fir: groveModel('fir', true),
    poplar: groveModel('poplar', true),
    hedge: vergePlant('hedge'),
    roof: new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4),
    sloop: rideModel('sloop'),
    casa_torre: rideModel('casa_torre'),
    locanda: rideModel('locanda'),
  }
  if (site) {
    // All faces use a single material. Drop the primitive's default
    // material groups so adjacent sectors can share an instance page.
    shapes.drum.clearGroups()
    shapes.alloy.clearGroups()
  }
  if (localStyle) {
    for (const shape of ['fell-wall', 'field-gate', 'parapet', 'rail'] as const) {
      const replacement = regionalModel(shape, localStyle, shapes[shape])
      if (replacement) {
        shapes[shape].dispose()
        shapes[shape] = replacement.full
        replacement.dispose()
      }
    }
    const leafy = biome === 'scotland' || biome === 'asturias' || biome === 'atlantic' || biome === 'dales'
    shapes.broadleaf.dispose()
    shapes.broadleaf = treeModel(stand?.[0] ?? (leafy ? 'orchard-elm' : 'oak'))
    if (leafy) {
      shapes.parasol.dispose()
      shapes.parasol = treeModel('ash')
    }
  }
  if (stand) {
    // The beech and Jura presets batch the nearest trees under different
    // names. Keep those batches intact, including their seasonal updates.
    const slot = city ? 'broadleaf' : beech ? 'beech' : jura ? 'spruce' : undefined
    if (slot) {
      shapes[slot].dispose()
      const tree = slot === 'broadleaf' ? stand[0] : stand[1]
      const crown = treeModel(tree)
      if (tree === 'silver-fir') crown.scale(.87, .78, .87)
      if (/fir|spruce|larch/.test(tree)) weatherSpruce(crown)
      shapes[slot] = crown
    }
  }
  // Use the Blender village kit on race roads too. Attach the joinery
  // once per house type before the camera and sun build their indices.
  if (site) {
    for (const shape of [
      'house', 'casa-red', 'casa-blue', 'casa-tall', 'locanda', 'casa_torre',
      'chalet', 'cottage', 'bastide', 'field-barn',
    ] as const) {
      const base = shapes[shape]
      if (!base || !hasJoinery(shape)) continue
      shapes[shape] = detailedBuilding(shape, base, localStyle)
      base.dispose()
      markWindows(shapes[shape])
      markFinishes(shapes[shape], shape, localStyle?.wall)
      indexStageModel(shapes[shape])
    }
  }
  weatherSpruce(shapes.fir)
  if (shadowFrustum || site) {
    if (site) {
      indexStageModel(shapes.fan)
      indexStageModel(shapes['cafe-front'])
      indexStageModel(shapes['cafe-tables'])
      indexStageModel(shapes['balcony-colours'])
      for (const shape of ['rail', 'pot', 'lamp'] as const) indexStageModel(shapes[shape])
    }
    for (const shape of ['walker', 'fir', 'spruce', 'shrub', 'hedge', 'holm-oak', 'broadleaf', 'poplar', 'parasol', 'chalet', 'rock', 'boulder', 'crag', 'cow'] as const) {
      indexStageModel(shapes[shape])
    }
  }
  let trees = 0
  let houses = 0
  const moorings = new Map<THREE.InstancedMesh, Float32Array>()
  let tide = 0
  const fawns: THREE.InstancedMesh[] = []
  const blooms: THREE.InstancedMesh[] = []
  const sectors: { group: THREE.Group; mid: number; far: THREE.Group }[] = []
  const treeFades = new Map<THREE.Group, Array<(remaining: number) => void>>()
  function showSector(group: THREE.Group, remaining: number) {
    group.visible = remaining > 0
    if (!group.visible) return
    const fades = treeFades.get(group)
    if (fades) for (const fade of fades) fade(remaining)
  }
  const far = new Set<THREE.Group>()
  const distantFir = broadcast && (ridgePass || dolomites) ? groveModel('fir-far', true) : null
  const vergeBatches: { mesh: THREE.InstancedMesh; mid: number; reach: number }[] = []
  const repaints: ((palette: string[]) => void)[] = []
  const coloursFor = (next: Season) => {
    const base = regionalPalette(style, next)
    return monument ? standColours(monument, next, base) : base
  }
  const palette = coloursFor(season)
  // The original Jura rides share a fixed lake. Scaled stages have different
  // valley floors, so place their lake below the lowest part of the road.
  const sea = typeof setting === 'object' && jura
    ? track.y.reduce((low, y) => Math.min(low, y), Infinity) - 12
    : (jura ? 486 : 0) - track.baseAlt
  let selectReflections: ((x: number, z: number) => void) | undefined
  const mirror = tossa || maresme ? coastalMirror(sea) : null
  // A transverse row shares the exact same centre and tangent. Keep
  // side() results independent for callers that alter a prop's position.
  let station = NaN
  let rowCentre: ReturnType<typeof trackAt>
  let tx = 0, tz = 0
  const side = (s: number, d: number) => {
    if (station !== s) {
      station = s
      rowCentre = trackAt(track, s)
      ;[tx, tz] = tangentAt(track, s)
    }
    if (limestoneCoast) d = -d
    const l = circuit ? d : THREE.MathUtils.clamp(d, -10, 10)
    return { x: rowCentre.x - tz * l, y: rowCentre.y, z: rowCentre.z + (tx * l + d - l) }
  }
  const naturalSlope = (s: number, d: number) => {
    if (city) return 0
    const w = Math.max(0, Math.abs(d) - 5)
    if (beach) return d > 0 ? Math.max(0, w - 13) * 0.09 : -Math.max(0, w - 5) * 0.49
    if (ridgePass) return w * (d > 0 ? 0.54 : -0.56)
    if (gardena && d < 0) {
      // A low shelf for a village below the hairpins, then the steeper valley wall.
      const rise = .31 + .12 * vnoise(s / 104, d / 72)
      return -(Math.min(w, 27) + .17 * Math.min(75, Math.max(0, w - 27)) + Math.max(0, w - 102)) * rise
    }
    if (alpine) return w * (d > 0 ? 0.32 + vnoise(s / 90, d / 60) * 0.25 : -(0.12 + vnoise(s / 70, d / 50) * 0.1))
    // An open valley floor: the cliff bands make the walls
    if (cliffCourse) return w * (0.02 + vnoise(s / 80, d / 50) * 0.05)
    if (pinewood || beech) return w * (0.05 + vnoise(s / 62, d / 45) * 0.22)
    if (falls) {
      // Preserve the raised shoulder under the crowd. Beyond it the fields
      // open up, except on the pass and the original waterfall ride.
      const rise = d > 0 ? .74 : .18
      if (w <= 2 || !bankStyle || bankStyle === 'pass') return w * rise
      const grade = bankStyle === 'hedgerow'
        ? .065 + .044 * vnoise(s / 80, d / 57)
        : (d > 0 ? .16 : .09) + .09 * vnoise(s / 100, d / 76)
      return 2 * rise + (w - 2) * grade
    }
    if (limestoneCoast && d > 0) {
      // A low shelf for homes above the road cut, then the wooded ridge.
      const shelf = Math.min(20, w) * (0.66 + 0.18 * Math.sin(s / 60))
      return shelf + Math.max(0, w - 20) * (0.22 + 0.16 * vnoise(s / 90, d / 72))
    }
    if (d < 0 && coast) return -w * (0.95 + 0.48 * Math.cos(s / 80))
    const noise = vnoise(s / 88, d / 80)
    if (outback) return w * (0.02 + noise * 0.09)
    if (dales) return w * ((d < 0 ? -0.14 : 0.17) + noise * 0.13)
    if (jura) {
      if (d < 0) return -w * (0.76 + noise * 0.35)
      return w * (0.24 + noise * 0.22)
    }
    if (tossa && d > 0) {
      // Level the village frontage and taper it back into the hillside at either end.
      const offset = (s + 320) % 960 - 320
      const shelf = 1 - THREE.MathUtils.smoothstep(Math.max(-offset, offset - 320), 0, 40)
      return Math.max(0, w - 9 * shelf) * (.42 + noise * .32)
    }
    return w * (d > 0 ? 0.42 + noise * 0.32 : -0.35 + noise * 0.24)
  }

  // The climb crests at sector 14. The tower appears on the earlier riverside pass.
  const paris = region === 'paris'
  const sight = RUNOUT + (monument ? sightStation(monument,ride.total) : ride.total - 120)
  const nav = monument==='gt-mende' ? gorge(track,RUNOUT+ride.total/3,place) : undefined
  const towerS = RUNOUT + (circuit?.tower ?? ride.total * .31212)
  const quay = paris ? parisQuay(track,towerS,place) : undefined
  const finish = RUNOUT + ride.total
  const linePoint = trackAt(track, finish)
  const summit = monument && finishMeadow(monument, finish, linePoint.x, linePoint.z)
  const crossing = monument && mountainCrossing(monument,track,RUNOUT,ride.total,side,place)
  const walks = pavingIndex()
  const corridor = monument && tourCorridor(monument,track,RUNOUT,ride.total,place,circuit,walks)
  const urban = monument && !circuit ? approachDistrict(monument,track,finish,sight,limestoneCoast,place,corridor?.inside,walks) : undefined
  const peyrou = monument === 'gt-peyrou'
  // Warm light reflected from the limestone squares on shaded elevations.
  const plan = approachPlan(monument)
  let disposeFans: (()=>void) | undefined
  let disposePlace: (()=>void) | undefined
  // North-facing facades pick up warm bounce from the square.
  const shaded = plan && (plan.bankM<0)!==limestoneCoast
  const masonry = plan ? withCloudShadow(toon({vertexColors:true,color:shaded ? new THREE.Color(2.49,1.98,1.44) : new THREE.Color(1.32,1.18,1.06)},true)) : undefined
  const stone = monument === 'gt-sacre-coeur' || peyrou
    ? withCloudShadow(toon({ vertexColors: true, color: new THREE.Color(2.4, 1.77, 1.28) }, true))
    : undefined
  const district = stone ? frenchStreets(track, sight, paris, stone, place) : undefined
  const wineRoad = monument && ['gt-libourne', 'gt-veneto'].includes(monument)
  const bank = plan ? Math.sign(plan.bankM) : 1
  const distance = plan ? Math.abs(plan.bankM) : paris ? 30 : 24
  const centre = side(sight, bank * distance)
  if (monument === 'gt-canova') centre.x += 61
  const plain = monument && ['gt-chambord','gt-milano','gt-reggio','gt-misano','gt-angers','gt-sacile','gt-libourne','gt-capitole','gt-mersey','gt-cardiff','gt-plumelec'].includes(monument)
  const sightZ=trackAt(track,sight).z
  const level = plan?.rise ?? 0
  const town = site && typeof setting === 'object' ? tourRoadside(setting,site,track,RUNOUT,RUNOUT+ride.total,sight,
    coast || (jura && !inland), side, meshY, place,rand,urban?.inside,walks) : undefined
  const townIndex = town && !city ? new RouteIndex(track) : undefined
  // Local basins sit just below the quays, independent of sea-level
  // elevation on the compressed profile. The low bed intersects the
  // water plane outside the harbour, ending it naturally at the banks.
  const inlet = plan && ['gt-miramare','gt-mersey','gt-cherbourg','gt-napoli','gt-sacile','gt-albi'].includes(plan.site)
  const wetSide = plan && ['gt-napoli','gt-sacile','gt-albi','gt-mersey'].includes(plan.site) ? -bank : bank
  const tarn = monument === 'gt-albi'
  const waterY = centre.y - (tarn ? 5.2 : 1.6)
  // Cut a shelf into the bank for the footprint, with a blended lip at the verge.
  function slope(s: number, d: number) {
    if(corridor?.inside(s))return corridor.slope(s,limestoneCoast?-d:d,naturalSlope(s,d))
    if (peyrou && Math.abs(s-sight)<430 && Math.abs(d)<150) {
      return naturalSlope(s,d)*Math.max(THREE.MathUtils.smoothstep(Math.abs(s-sight),335,430), THREE.MathUtils.smoothstep(Math.abs(d),90,150))
    }
    if (tarn && Math.abs(s-sight+88)<348) {
      // Pont Neuf spans the Tarn, with the old bridge to rider right.
      // Keep the cathedral above the far quay, in the same frame as the roofline.
      const u=s-sight
      const w=Math.abs(d)
      const river=THREE.MathUtils.smoothstep(u,-208,-174)*(1-THREE.MathUtils.smoothstep(u,-26,-6))
      const weight=(1-THREE.MathUtils.smoothstep(Math.abs(u+88),265,348)) *
        THREE.MathUtils.smoothstep(w,6.6,10)*(1-THREE.MathUtils.smoothstep(w,182,278))
      return THREE.MathUtils.lerp(naturalSlope(s,d),centre.y-trackAt(track,s).y+.48-river*10,weight)
    }
    if (urban?.inside(s) && Math.abs(s-sight)>142) {
      const relief=naturalSlope(s,d)
      return relief*THREE.MathUtils.smoothstep(Math.abs(d),36,85)
    }
    if (monument==='gt-chambord') {
      // The château and the lawns share the flat Cosson valley floor.
      const k=(1-THREE.MathUtils.smoothstep(Math.abs(s-sight),860,1300))*(1-THREE.MathUtils.smoothstep(Math.abs(d),310,530))
      const target = (centre.y-trackAt(track,s).y)*THREE.MathUtils.smoothstep(Math.abs(d),8,42)
      return THREE.MathUtils.lerp(naturalSlope(s,d),target,k)
    }
    // Keep the rear of the plaza on the same terrace as the civic buildings.
    const deepSquare=plan && ['piazza','avenue','ruins','village'].includes(plan.setting)
    const terrace=deepSquare ? (1-THREE.MathUtils.smoothstep(Math.abs(d),distance+63,distance+118)) *
      (1-THREE.MathUtils.smoothstep(Math.abs(s-sight),112,170)) : 0
    const base = naturalSlope(s, d) * (1 - (town?.street(s,d) ?? 0)) * (1-terrace)
    if (!plan) return base
    const u=Math.abs(s-sight)
    if(u>187) return base
    // Keep the square level across the footprint, with a separate shelf for
    // the opposite street. Blend back into the original biome on both sides.
    const street=THREE.MathUtils.smoothstep(Math.abs(d),5,10) *
      (1-THREE.MathUtils.smoothstep(Math.abs(d),24,43)) *
      (1-THREE.MathUtils.smoothstep(u,142,187))
    let floor=base*(1-street)
    if(inlet && d*wetSide>7){
      const offset=Math.abs(d)
      const shore=THREE.MathUtils.smoothstep(offset,7,12)*(1-THREE.MathUtils.smoothstep(offset,86,147))*
        (1-THREE.MathUtils.smoothstep(u,102,148))
      floor=THREE.MathUtils.lerp(floor,waterY-trackAt(track,s).y-5,shore)
      if(wetSide!==bank) return floor
      // Only a narrow neck of rock connects the headland to the coast.
      const island=1-THREE.MathUtils.smoothstep(u,17,31)
      return THREE.MathUtils.lerp(floor,centre.y+level-trackAt(track,s).y,island*
        THREE.MathUtils.smoothstep(offset,7,12)*(1-THREE.MathUtils.smoothstep(offset,distance+9,distance+22)))
    }
    if (plan.site === 'gt-mende' && d * bank > 4) {
      // Continue the grade across the apron so the uphill verge cannot
      // occlude the hangar on the inside of the final bend.
      const apron = THREE.MathUtils.smoothstep(d * bank,4,10) *
        (1 - THREE.MathUtils.smoothstep(d * bank,43,65)) *
        (1 - THREE.MathUtils.smoothstep(u,54,94))
      return THREE.MathUtils.lerp(floor, centre.y + level - trackAt(track,s).y, apron)
    }
    const square = distance>=30
    if (d * bank <= 5 || u > (square ? 135 : 78)) return floor
    const weight = THREE.MathUtils.smoothstep(Math.abs(d), 6, 14)
      * (1 - THREE.MathUtils.smoothstep(Math.abs(d), distance+22,distance+54))
      * (1 - THREE.MathUtils.smoothstep(u, square ? 83 : 36, square ? 135 : 78))
    const shelf = (centre.y + level - trackAt(track,s).y)
    // Let the ground climb towards a high base instead of extruding a
    // retaining wall across the approach on uphill and downhill roads.
    const inset = THREE.MathUtils.smoothstep(Math.abs(d),5,Math.max(14,distance-18))
    return THREE.MathUtils.lerp(floor, shelf * inset, weight)
  }

  /** The terrain's height at (s, d): the near profile, the folded far hills beyond 260 m */
  function groundY(s: number, d: number, p = side(s, d), x = p.x, ridge = vnoise(x / 420, d / 290)) {
    const w = Math.abs(d)
    let y: number
    if (!city && w >= 260 && !(coast && d < 0)) {
      // Where the cliff bands stand, they are the relief: the generic hills stay low
      const relief = cliffCourse ? 55 : { coast: 95, massif: 310, jura: 205, dales: 107, outback: 32 }[style]
      y = p.y + relief * (1 + ridge) * Math.min(1.7, w / 750)
      if (style === 'massif' && d < 0) y -= 220
      if (jura && !inland && d < 0 && w <= 400) y = sea - 14
      if (ridgePass && d < 0) y -= 300
      if (gardena && d < 0) y -= 192 + 35 * vnoise(x / 180, d / 140)
      if (beach && d > 0) y = p.y + w * (0.11 + 0.07 * ridge)
      if (dales && d < 0) y -= 41
    } else y = p.y + slope(s, d) - 0.09
    if (monument && !city && !plain && w > 150 && !(d<0 && (coast || (jura && !inland)))) {
      // A broken foreground ridge in front of the long skyline. Keep the
      // valley floor, headlands and authored passes under their own control.
      const face = vnoise(x / 188, d / 128)
      const shoulder = THREE.MathUtils.smoothstep(w,150,480)*(1-THREE.MathUtils.smoothstep(w,700,1600))
      y += shoulder * (alpine ? 138 : jura ? 88 : dales ? 45 : 28) * (.42+face)
    }
    if (plain && w>70 && !(coast && d<0)) {
      // The Loire floodplain and the Po basin have low, distant horizons.
      const k = THREE.MathUtils.smoothstep(w,70,230)
      const low = monument==='gt-chambord' ? centre.y : p.y
      y = THREE.MathUtils.lerp(y,low-.15+(1+ridge)*Math.min(12,Math.max(0,w-345)*.016),k)
      // Keep the terminal plain around Cardiff and Liverpool, then
      // fold the fields into the valley sides before the town begins.
      if (dales) {
        const rural = 1 - THREE.MathUtils.smoothstep((s - RUNOUT) / ride.total, 0.64, 0.78)
        const rise = THREE.MathUtils.smoothstep(w, 80, 600)
        const shoulder = 0.86 + 0.6 * ridge + 0.23 * vnoise(x / 130, d / 143)
        y += rural * rise * shoulder * (monument === 'gt-cardiff' ? 68 : 84)
      }
    }
    if(tarn && w>168){
      const blend=(1-THREE.MathUtils.smoothstep(Math.abs(s-sight),440,940))*THREE.MathUtils.smoothstep(w,168,230)
      y=THREE.MathUtils.lerp(y,p.y+Math.max(0,w-260)*.034*(1+ridge),blend)
    }
    if (summit) {
      // Preserve the model's level footprint inside the new hillside. In
      // particular the cross on the right at Colombier sits above the bend.
      const shelf = d * bank > 5
        ? (1 - THREE.MathUtils.smoothstep(Math.abs(s - sight), 40, 100))
          * (1 - THREE.MathUtils.smoothstep(w, distance + 16, distance + 49))
        : 0
      if (shelf < 1) y = THREE.MathUtils.lerp(summit.ground(s, d, p, y), y, shelf)
    }
    if (corridor) y = corridor.highGround(s, d, p.y, y, p)
    if(crossing)return crossing.ground(s,d,p.y,y)
    return nav ? nav.ground(s,d,x,p.z,p.y,y) : y
  }

  /** The height of the terrain mesh itself at (s, d): linear between its lateral rows, as the triangles are */
  function meshY(s: number, d: number): number {
    let j = 0
    while (j < OFFSETS.length - 2 && OFFSETS[j + 1] < d) j++
    const a = OFFSETS[j]
    const b = OFFSETS[j + 1]
    const t = Math.max(0, Math.min(1, (d - a) / (b - a)))
    return groundY(s, a) * (1 - t) + groundY(s, b) * t
  }

  // The authored corridors advance along +X. Beyond the near shoulder
  // side() runs parallel to Z, mirrored on the Garraf coast.
  const birds = soaringBirds(root, (x, z) => {
    let lo = 0, hi = track.n - 1
    if (x < track.x[lo] || x > track.x[hi]) return null
    while (hi > lo + 1) {
      const mid = (hi + lo) >> 1
      if (track.x[mid] < x) lo = mid
      else hi = mid
    }
    const s = track.s[lo]
    const d = (limestoneCoast ? -1 : 1) * (z - track.z[lo])
    return meshY(s, d)
  }, coast || (jura && !inland) ? sea : null, track.baseAlt)

  // Route crowns, kerbs, paint and wet asphalt use the same material as GPS rides.
  const base = newBuf()
  const paint = newBuf()
  // The concept frames' road: blue-grey asphalt, crisp white edge lines, the verge right beyond
  const tarmac = new THREE.Color(outback ? '#565462' : dales ? '#5e5f6a' : '#5f6170')
  const samples = Array.from(track.s).slice(0, track.n)
  const run = (from: number, to: number) => [from, ...samples.filter(s => s > from && s < to), to]
  const roads = circuit ? [
    run(0, hillEntry), run(hillExit, avenue), run(lastLap, finish),
  ] : [samples]
  for (const stations of roads) addRoadStrips(base, paint, track, stations, {
    half: 3.25,
    section: s => countrySection(track, s, 3.25, Math.abs(s - RUNOUT), Infinity, alpine || pinewood || dales || cliffCourse),
    asphalt: tarmac,
    lineGaps: circuit ? [[hillEntry-30,hillEntry+30], [hillExit-30,hillExit+30],
      [hillEntry+circuit.hillLap-30,sight+165], [avenue-45,track.total]] : nav ? [[nav.station-520,nav.station+515]]
      : paris ? [[sight-774,sight+104]] : peyrou ? [[sight-298,sight+218]] : plan && (pavedSquare(plan)||plan.setting==='circuit') ? [[sight-143,sight+109]] : undefined,
    surface: paris ? s=>SURFACES.indexOf((s>sight-730 && s<sight+86) || s>=avenue-40 ? 'cobbles':'asphalt')
       : plan && (plan.setting==='piazza'||['gt-milano','gt-colosseo','gt-sacile'].includes(plan.site))
         ? s=>SURFACES.indexOf(s>sight-133 && s<sight+84?'cobbles':'asphalt') : undefined,
    zebras: peyrou ? [sight-76,sight-14] : paris ? [sight-755] : undefined,
    edgeLines: !beach && !dales,
    shoulder: limestoneCoast ? new THREE.Color('#977864') : undefined,
    dashes: !dales && !beach,
  })
  const asphalt = stripMesh(base, mats.ourBase)
  const pavement = asphalt ? roadHeight(asphalt.geometry) : undefined
  const markings = stripMesh(paint, mats.ourOver)
  if (asphalt) root.add(asphalt)
  if (markings) root.add(markings)

  // A continuous terrain ribbon, with a second layer of distant folded hills.
  const offsets = circuit ? [-12,-7,-5,0,5,7,12] : crossing ? [...OFFSETS,...[4.28,4.92,5.25,8,10,17,28,58,108,186,219,292,347].flatMap(d=>[d,-d])].sort((a,b)=>a-b) : nav ? [...OFFSETS,...Array.from({length:72},(_,i)=>i*5+10)].sort((a,b)=>a-b).filter((x,i,a)=>!i||a[i-1]!==x) : OFFSETS
  // Keep the 30 approach and 100 run-out rows. Surface placement reads
  // doubles until the mesh is complete, just as it does along the road.
  const rows = Math.ceil(track.total / 5)
  const vertices = (rows + 131) * offsets.length
  const positions = new Float64Array(vertices * 3)
  const colours = new Float32Array(vertices * 3)
  const faces = new (vertices > 65535 ? Uint32Array : Uint16Array)((rows + 130) * (offsets.length - 1) * 6)
  let corner = 0
  const grass: [number, number][] = []
  const colour = new THREE.Color()
  const ochre = new THREE.Color('#d76536'), sand = new THREE.Color('#e79c6b')
  const pigments = new Map<string, THREE.Color>()
  function pigment(css: string) {
    let c = pigments.get(css)
    if (!c) pigments.set(css, c = new THREE.Color(css))
    return c
  }
  const setPigment = (css: string) => colour.copy(pigment(css))
  for (let i = -30; i <= rows + 100; i++) {
    const s = THREE.MathUtils.clamp(i / rows, 0, 1) * track.total
    const skipRow = circuit && ((s > hillEntry && s < hillExit) || (s > avenue && s < lastLap) || s > finish)
    const extension = i < 0 ? i * 18 : i > rows ? (i - rows) * 18 : 0
    for (let j = 0; j < offsets.length; j++) {
      const d = offsets[j]
      const w = Math.abs(d)
      const p = side(s, d)
      const x = p.x + extension
      const ridge = vnoise(x / 420, d / 290)
      const y = groundY(s, d, p, x, ridge) - (circuit ? .07 : 0)
      const k = (i + 30) * offsets.length + j
      positions[k * 3] = x
      positions[k * 3 + 1] = y
      positions[k * 3 + 2] = p.z
      const shade = w > 85 ? 0.92 + 0.16 * ridge : 0.88 + 0.32 * vnoise(x / 16, d / 21) + 0.1 * rand()
      const tint = crossing?.shade(s, d) ?? corridor?.highColour(s, d, p) ?? summit?.colour(s, d, x, p.z)
      if(tint)setPigment(tint)
      else if(nav && nav.intensity(s)>.1 && w>=5){
        const r=nav.radius(x-nav.origin.x,p.z-nav.origin.z)
        const grassland=r>1 && r<1.4 && d>50
        const scrub=Math.sin(x*.45+d*13.72)+Math.cos(x*.17-d*.65)
        setPigment(grassland? (r<1.17?'#b0a276':'#a0a861'):w<7?'#aa9680':r<1?'#aaa68d':scrub>.43?'#65723f':scrub<-.6?'#aea99c':'#77784b')
      }
      else if (urban?.inside(s) && w<36 && Math.abs(s-sight)>142) setPigment('#b5ae9e')
      else if (monument==='gt-chambord' && Math.abs(s-sight)<875 && w<360) setPigment(w<5?'#bcb295':'#809749')
      else if (plan && pavedSquare(plan) && Math.abs(s-sight)<125 && w<44) setPigment('#c5b298')
      else if (city) setPigment(w < 25 ? '#bcb09d' : '#819066')
      else if (redCentre && w < 600) {
        const scrub = vnoise(x / 65, d / 29)
        const wash = Math.abs(Math.sin(x / 157 + d / 92) + .32 * Math.sin(d / 28))
        setPigment('#a43621').lerp(ochre, .54 + .46 * scrub)
          .lerp(sand, .7 * (1 - THREE.MathUtils.smoothstep(wash, .04, .24)))
      }
      else if (beach && d < -5) setPigment(d >= -12 ? '#ebd6b7' : '#f5cb83')
      else if (limestoneCoast && w < 260) {
        const scrub = d >= 22 && (d > 44 || ridge > -0.02)
        setPigment(scrub ? (d > 85 ? '#607d61' : '#859041') : d < 0 ? '#b38979' : '#ccac96')
      } else if (gardena && d <= -150 && w < 990) {
        setPigment('#346551').lerp(pigment('#a2ac5c'), .46 + .4 * vnoise(x / 120, d / 66))
      } else if (gardena && w < 150 && w > 7) {
        const meadowShade = .77 + .17 * vnoise(x / 39, d / 22)
        grass.push([k, shade * meadowShade])
        setPigment(palette[0]).multiplyScalar(meadowShade)
      } else if (tossa && d > 7 && d <= 85 && vnoise(x / 54, d / 28) > -.23) {
        setPigment('#799343')
      } else if (broadcast && ridgePass && d > 7 && d <= 44 && vnoise(x / 47, d / 18) > -.32) {
        grass.push([k, shade * .74])
        setPigment(palette[0]).multiplyScalar(.74)
      } else if (ridgePass && d > 7) {
        if (foothills && d < 400) {
          const patch = vnoise(x / 82, d / 48)
          if (patch < -.38) setPigment(monument === 'gt-colombier' ? '#9a9c8b' : '#b9a784')
          else {
            const light = .81 + .16 * patch
            grass.push([k, shade * light])
            setPigment(palette[0]).multiplyScalar(light)
          }
        } else setPigment('#aba8a1')
      } else if (dales && site && w >= 110 && w <= 600 && s < RUNOUT + 0.7 * ride.total) {
        const patch = vnoise(x / 121, d / 92)
        const light = 0.72 + 0.22 * patch + 0.085 * ridge
        grass.push([k, shade * light])
        setPigment(palette[0]).multiplyScalar(light)
      } else if ((w <= 22 && d >= -12) || (dales && w <= 600) || (outback && w <= 400) || (jura && w <= 44 && d >= -12)) {
        grass.push([k, shade])
        setPigment(palette[0])
      } else if (outback) setPigment('#b05b43').lerp(pigment('#c79a88'), Math.min(1, w / 2900))
      else if (jura && w < 990) setPigment(d < 0 && w < 260 ? '#a6b0a1' : d < 0 ? '#3f7448' : '#285b50')
      else if (w >= 400) setPigment('#557580').lerp(pigment('#bacbd0'), Math.min(1, w / 3800))
      else if ((d < 0 && coast) || (d > 12 && ridge > 0.2)) setPigment(coast ? '#c88c63' : '#ba8268')
      else setPigment('#507457')
      colour.multiplyScalar(shade)
      colour.toArray(colours, k * 3)
      if (i > -30 && j) {
        // Leave degenerate triangles in skipped rows to preserve ribbon indexing.
        if (skipRow) { corner += 6; continue }
        const a = k - offsets.length
        faces[corner++] = a - 1
        faces[corner++] = a
        faces[corner++] = k - 1
        faces[corner++] = a
        faces[corner++] = k
        faces[corner++] = k - 1
      }
    }
  }
  // Barycentric sampling on the same triangles as the ground. On the cliffs
  // near a reservoir even a few metres between rows matters for tree roots.
  function surface(s:number,d:number) {
    const row=s/track.total*rows
    const i=Math.floor(row)
    const j=offsets.findIndex(v=>v>=d)-1
    const a=row-i, b=(d-offsets[j])/(offsets[j+1]-offsets[j])
    const stride=offsets.length*3
    const k=(i+30)*stride+j*3
    function axis(n:number){
      const o=k+n
      return a+b<=1 ? positions[o]*(1-a-b)+positions[o+stride]*a+positions[o+3]*b
        : positions[o+stride+3]*(a+b-1)+positions[o+stride]*(1-b)+positions[o+3]*(1-a)
    }
    return {x:axis(0),y:axis(1),z:axis(2)}
  }
  if ((alpine || ridgePass || dales || jura) && !city && !plain && !circuit) {
    shadeValleys(positions, colours, offsets, grass)
  }
  const terrain = new THREE.BufferGeometry()
  terrain.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  terrain.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  terrain.setIndex(new THREE.BufferAttribute(limestoneCoast ? faces.reverse() : faces, 1))
  terrain.computeVertexNormals()
  const updateTerrain = maresme || redCentre ? coastalTerrainLod(terrain, offsets.length) : null
  updateTerrain?.(30 + rows * RUNOUT / track.total)
  const ground = new THREE.Mesh(terrain, land)
  root.add(ground)
  if (shadowFrustum || monument) {
    // Let riders, village fronts and spectators fill the depth buffer
    // before shading the terrain and sea behind them. The sky draws at .25.
    ground.renderOrder = .125
    if (!updateTerrain) clipRibbon(ground, offsets.length)
    // Depth from the peloton and road furniture can reject covered
    // asphalt before running its grain, wetness and surface shaders.
    if (asphalt) {
      asphalt.renderOrder = .03125
      clipRibbon(asphalt)
    }
    if (markings) {
      markings.renderOrder = .046875
      clipRibbon(markings)
    }
  }
  // Garraf reverses the ribbon and the coastal LOD has its own ordering.
  const releaseDepth = terrainPaint && ground.renderOrder > 0 && !limestoneCoast && !updateTerrain
    ? backSlopeDepth(ground) : null
  repaints.push((p) => {
    const c = terrain.getAttribute('color')
    for (const [k, shade] of grass) {
      setPigment(p[0]).multiplyScalar(shade)
      c.setXYZ(k, colour.r, colour.g, colour.b)
    }
    c.needsUpdate = true
  })
  if (limestoneCoast) {
    // Two distant folds of the Garraf massif. The near outline falls into
    // coves, leaving open water between successive points on the horizon.
    for (const layer of [0, 1]) {
      const strip = new THREE.BufferGeometry()
      const xyz: number[] = []
      const rgb: number[] = []
      const index: number[] = []
      const z = trackAt(ride, 0).z
      for (let i = -65; i <= track.total / 23 + 130; i++) {
        const x = track.x[0] + i * 23
        const reach = 0.5 + 0.5 * Math.cos(i * 0.066 - layer * 1.8)
        const height = (layer ? 238 : 135) * (0.29 + 0.66 * Math.cos(i * 0.088 + layer) + 0.22 * vnoise(i / 8, layer))
        const front = z + 635 + 780 * layer - 130 * reach
        const row = xyz.length / 3
        for (let j = 0; j < 5; j++) {
          const k = row + j
          const h = height * [0, 0.35, 0.48, 0.79, 1][j] + 8 * Math.sin(i * 1.67 + j)
          xyz.push(x, sea + h - 9, front + [0, 18, 42, 105, 235][j] + 8 * Math.sin(i * 0.29 + j))
          colour.set(layer ? '#6288bd' : ['#a78d87', '#d2ab92', '#647e5f', '#75916b', '#607778'][j])
          colour.multiplyScalar(0.61 + 0.2 * Math.sin(i + j))
          rgb.push(colour.r, colour.g, colour.b)
          if (j && row) index.push(k - 6, k - 5, k, k - 6, k, k - 1)
        }
      }
      strip.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
      strip.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
      strip.setIndex(index)
      strip.computeVertexNormals()
      root.add(new THREE.Mesh(strip, land))
    }
  }
  if (coast || (jura && !inland)) {
    // Sample the same cross sections as the cliffs. On each row, find where
    // the beach or rock slope reaches the water and feather out to deep blue.
    const bands = [-320, 0, 5, 14, 26, 42, 64, 96, 142, 230, 420, 810, 1600, 3800, 14000]
    const segments = Math.ceil(track.total / 12)
    const ocean = new THREE.PlaneGeometry(1, 1, segments + 2, bands.length - 1)
    const pos = ocean.getAttribute('position')
    const n = pos.count
    const shore = new Float32Array(n)
    const depth = new Float32Array(n)
    for (let i = -1; i <= segments + 1; i++) {
      const s = THREE.MathUtils.clamp(i / segments, 0, 1) * track.total
      const edge = side(s, -10)
      const lip = (beach ? 10 : 5) + Math.max(0, edge.y - sea) * 100 / Math.max(1, -slope(s, beach ? -110 : -105))
      const x = edge.x + (i < 0 ? -14000 : i > segments ? 14000 : 0)
      for (let j = 0; j < bands.length; j++) {
        const d = bands[limestoneCoast ? j : bands.length - 1 - j]
        const k = j * (segments + 3) + i + 1
        pos.setXYZ(k, x, sea, edge.z + (limestoneCoast ? 1 : -1) * (d - 10))
        shore[k] = Math.max(0, d - lip)
        depth[k] = Math.min(jura ? 5 : 14, shore[k] * 0.12)
      }
    }
    ocean.computeVertexNormals()
    ocean.setAttribute('wSea', new THREE.BufferAttribute(new Float32Array(n).fill(jura ? 0 : 1), 1))
    ocean.setAttribute('wShore', new THREE.BufferAttribute(shore, 1))
    ocean.setAttribute('wDepth', new THREE.BufferAttribute(depth, 1))
    ocean.setAttribute('wClass', new THREE.BufferAttribute(new Float32Array(n), 1))
    ocean.setAttribute('wFlow', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    const seaMesh = new THREE.Mesh(ocean, mats.water)
    if (shadowFrustum || monument) seaMesh.renderOrder = .2
    root.add(seaMesh)
  }

  if(corridor?.water)root.add(corridor.water(mats.water))
  if(crossing?.water)root.add(crossing.water(mats.water))
  if(nav)root.add(nav.river(mats.water))
  if(inlet) for(const shoreSide of tarn ? [-1,1] : [wetSide]){
    const basin=new THREE.PlaneGeometry(1,1,72,8)
    const pos=basin.getAttribute('position')
    const depth=new Float32Array(pos.count),shore=new Float32Array(pos.count)
    const flow=new Float32Array(pos.count*3)
    const widths=[8,10,12,16,24,44,74,108,148]
    for(let i=0;i<=72;i++){
      const s=sight+(i-36)*4-(tarn?108:0)
      for(let j=0;j<widths.length;j++){
        const d=shoreSide*widths[j],p=side(s,d),k=j*73+i
        // At the upstream end follow the falling road to keep the surface
        // below the promenade, even on steep early coastal descents.
        const y=Math.min(waterY,p.y-1.06)
        pos.setXYZ(k,p.x,y,p.z)
        depth[k]=Math.max(0,y-meshY(s,d))
        shore[k]=Math.min(widths[j]-8,depth[k]*4)
        if(!coast)flow[3*k]=.38
      }
    }
    basin.computeVertexNormals()
    basin.setAttribute('wSea',new THREE.BufferAttribute(new Float32Array(pos.count),1))
    basin.setAttribute('wShore',new THREE.BufferAttribute(shore,1))
    basin.setAttribute('wDepth',new THREE.BufferAttribute(depth,1))
    basin.setAttribute('wClass',new THREE.BufferAttribute(new Float32Array(pos.count),1))
    basin.setAttribute('wFlow',new THREE.BufferAttribute(flow,3))
    root.add(new THREE.Mesh(basin,mats.water))
  }

  // Small props share a handful of instance batches per sector. Large
  // silhouettes remain visible on the skyline independent of near detail.
  const obj = new THREE.Object3D()
  const shift = monument === 'gt-portet' ? galleryShift(ride.total) : 0
  const tunnelStart = monument === 'gt-portet' ? trackAt(track, finish + shift - 1120).x : Infinity
  const tunnelEnd = monument === 'gt-portet' ? trackAt(track, finish + shift - 900).x : -Infinity
  const townStart = urban ? trackAt(track, finish - 3100).x : Infinity
  let batch = new Map<Shape, Prop[]>()
  const onLand = (d: number) => !(coast && d < -6) && !(jura && !inland && d < -6) && !(beach && d < 0)
  const standGround = (s: number, d: number) => {
    const p = surface(s, limestoneCoast ? -d : d)
    // The cobbled approach is lined with raised pavements. The terrain
    // beneath them sits below the slab and would swallow shoes and shins.
    const u = s - sight
    if (stone && Math.abs(d) >= 3.52 && u >= (paris ? -790 : -322) && u < (paris ? 126 : 296))
      p.y = Math.max(p.y, trackAt(track, s).y + .11)
    return p
  }
  const climbs = monument && pavement && typeof document !== 'undefined' ? tourClimbs({
    key: monument, root, track, start: RUNOUT, finish, floor: pavement,
    fan: shapes.fan, shirts: village.material('cheering', painted), lit, painted,
    surface: standGround,
    settle: town?.settle,
    space: town?.space,
    place: (shape, x, y, z, w, h, depth, ink, yaw, lean) =>
      place(shape, x, y, z, w, h, depth, ink, yaw, lean, .96),
    open: (s, d) => {
      if (junction(s, 30) || (s >= hillEntry && s < hillExit)) return false
      if (s > finish - 145 || Math.abs(s - sight) < 87 || nav?.intensity(s)) return false
      if (crossing && Math.abs(s - crossing.station) < 144) return false
      if (monument === 'gt-portet' && s > finish + shift - 1076 && s < finish + shift - 928) return false
      if (monument === 'gt-chambord' && s > sight - 990) return false
      return !d || (onLand(limestoneCoast ? -d : d) && !crossing?.shade(s, d))
    },
    turnout: (s, d, p) => !city && Math.abs(s - sight) > 168 && !corridor?.inside(s)
      && !urban?.inside(s) && !town?.street(s, d) && (townIndex?.nearest(p.x, p.z, 10).d ?? 10) > 6.6,
  }) : undefined
  function prop(...args: Parameters<typeof place>) {
    const [shape, x, , z, , h] = args
    if (canScatter(shape, x, z, h)) return place(...args)
  }
  function canScatter(shape: Shape, x: number, z: number, h: number) {
    if (climbs?.reserved(x, z)) return false
    if (tarn && x>centre.x-255 && x<centre.x+170 && Math.abs(z-centre.z)<340) return false
    if (corridor?.protectedArea(x,z)) return false
    if (nav && Math.abs(x-nav.origin.x)<510 && Math.abs(z-nav.origin.z)<560) return false
    if (townIndex && x > tunnelStart && x < tunnelEnd) {
      // Exclude the hillside conifers that can poke through the tunnel lining.
      const near=townIndex.nearest(x,z,24)
      if (near.i>=0 && near.d<22) return false
    }
    if (urban && x > townStart && Math.abs(x-centre.x)>145) {
      const near=townIndex?.nearest(x,z,38)
      if (near && near.i>=0 && urban.inside(track.s[near.i])) return false
    }
    if (monument==='gt-chambord' && Math.abs(x-centre.x)<780 && Math.abs(z-centre.z)<1100) return false
    if (peyrou && x > centre.x-320 && x < centre.x+245 && Math.abs(z-centre.z)<155) return false
    if (townIndex && shape !== 'parapet' && (shape !== 'box' || h > 2.5)) {
      const near = townIndex.nearest(x,z,20)
      if (near.i >= 0 && near.d < 19) {
        const d = (z - track.z[near.i]) * (limestoneCoast ? -1 : 1)
        if (town!.street(track.s[near.i],d) > .25) return false
      }
    }
    // The local stage design owns the forecourt and its sightline.
    if(plan && Math.abs(x-centre.x)<155 && Math.abs(z-sightZ)<110 && shape!=='sloop') return false
    return true
  }
  function place(
    shape: Shape,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    depth: number,
    ink: string | number,
    yaw = 0,
    lean = 0,
    shade = 0.82 + rand() * 0.28,
  ) {
    // A spectator on a kerb can be in the middle of the *other*
    // street at a merge. Check against every branch, once at build time.
    if (cityRoads && (shape === 'fan' || shape === 'walker' || shape === 'lamp' ||
        shape === 'bench' || shape === 'stall' || shape === 'pot' || shape === 'broadleaf') &&
        cityRoads.nearest(x, z, 4.12).d < 4.12) return
    obj.position.set(x, y, z)
    obj.rotation.set(0, yaw, lean)
    obj.scale.set(w, h, depth)
    obj.updateMatrix()
    if (!batch.has(shape)) batch.set(shape, [])
    const matrix = obj.matrix.clone()
    batch.get(shape)!.push({ matrix, colour: ink, shade })
    return matrix
  }
  function flush(parent: THREE.Group, mid?: number) {
    for (const [shape, props] of batch) {
      const tree = ['oak-far', 'jura-spruce-far', 'arolla', 'jura-spruce', 'wind-larch', 'parasol-far', 'parasol', 'cypress', 'spruce', 'beech', 'broadleaf', 'gum', 'ghost-gum-far', 'palm', 'olive', 'holm-oak', 'fir', 'poplar'].includes(shape)
      const material = wood && shapes[shape].hasAttribute('aTimber') ? wood : roadsideStone(shape) ? vergeStone : HEROES.has(shape) ? hero : shape === 'spinifex' ? tussocks : tree ? leaves : shapes[shape].hasAttribute('color') ? painted : lit
      const geometry = distantFir && shape === 'fir' && far.has(parent) ? distantFir : shapes[shape]
      const surfaceMaterial = shape === 'alloy' ? metal
        : shape === 'shrub' || shape === 'hedge' || shape === 'garrigue' || shape === 'garrigue-far' ? solidLeaves
        : shape === 'village-paving' ? (paving ??= pavingStones(withCloudShadow(toon({}, true)), contacts.footprint))
        : site && (shape === 'fan' || shape === 'walker') ? village.material(shape === 'fan' ? 'cheering' : 'clapping', material)
        : geometry.hasAttribute('aPart') ? village.material(shape, material, geometry.hasAttribute('aPane')) : material
      const mesh = new THREE.InstancedMesh(geometry, surfaceMaterial, props.length)
      mesh.name = shape
      if (tree) mesh.renderOrder = .0625
      if (HEROES.has(shape)) mesh.renderOrder = .15625
      if (broadcast && mid !== undefined) {
        // Each batch spans 320 m. Leave at least 160 m of detail beyond its nearest edge.
        if (shape === 'tuft' || shape === 'blooms' || (redCentre && (shape === 'spinifex' || shape === 'ironstone'))) vergeBatches.push({ mesh, mid, reach: 320 })
        if (shape === 'hedge' || shape === 'shrub') vergeBatches.push({ mesh, mid, reach: 480 })
      }
      mesh.userData.caster = parent !== root && shape !== 'blooms' && shape !== 'tuft' && shape !== 'spinifex' && shape !== 'ironstone' && !far.has(parent) && !HEROES.has(shape)
      if (shape === 'fawn') {
        fawns.push(mesh)
        mesh.visible = season === 'spring' || season === 'summer'
      }
      if (shape === 'blooms') {
        blooms.push(mesh)
        mesh.visible = season !== 'winter'
      }
      if (tree) {
        trees += mesh.count
        const fades = treeFades.get(parent) ?? []
        paintCrown(mesh.geometry)
        fades.push(treeCoverage(mesh))
        treeFades.set(parent, fades)
      }
      if (['casa-blue', 'casa-red', 'casa-tall', 'bastide', 'field-barn', 'horreo'].includes(shape) || shape === 'house' || shape === 'barn' || shape === 'roof' || shape === 'chalet' || shape === 'cottage' || shape === 'casa_torre' || shape === 'locanda') houses += mesh.count
      props.forEach((v, i) => mesh.setMatrixAt(i, v.matrix))
      const floating = shape === 'boat' || shape === 'sloop' || (maresme && shape === 'llaut')
      if (floating) moorings.set(mesh, Float32Array.from(mesh.instanceMatrix.array))
      if (shape === 'fan' || shape === 'walker' || shape === 'lamp' ||
          shape === 'stall' || shape === 'pot' || shape === 'cafe-tables') town?.settle(mesh)
      contacts.register(mesh, tree)
      village.register(shape, mesh)
      const repaint = (p: string[]) => {
        props.forEach((v, i) => {
          setPigment(typeof v.colour === 'number' ? p[v.colour] : v.colour)
          if (tree && typeof v.colour === 'number') tintStand(colour, v.matrix, biome, season)
          mesh.setColorAt(i, colour.multiplyScalar(v.shade))
        })
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      }
      if (shadowFrustum && !moorings.has(mesh)) mesh.userData.stageBatch = true
      repaint(palette)
      if (props.some((v) => typeof v.colour === 'number')) repaints.push(repaint)
      parent.add(mesh)
      if (mirror && (floating || (shape === 'crag' && parent === root))) {
        const reflection = new THREE.InstancedMesh(geometry, mirror, mesh.count)
        if (shape === 'crag') {
          // The headlands share one course-wide batch. Avoid projecting every
          // cape on the 11 km route just to draw the one across this bay.
          let lastX = Infinity
          selectReflections = (x, z) => {
            if (Math.abs(x - lastX) < 80) return
            lastX = x
            reflection.count = 0
            for (const { matrix } of props) {
              if (Math.hypot(matrix.elements[12] - x, matrix.elements[14] - z) < 1900)
                reflection.setMatrixAt(reflection.count++, matrix)
            }
            reflection.instanceMatrix.needsUpdate = true
            reflection.boundingSphere = null
          }
        } else reflection.instanceMatrix = mesh.instanceMatrix
        reflection.name = 'Bay reflections'
        reflection.userData.lookSkip = true
        parent.add(reflection)
      }
    }
    batch = new Map()
  }

  /**
   * The hero landforms of the concept frames (tools/ride-models.py): far set pieces seen down the road, a few kilometres off,
   * their face turned to the route. `ahead` and `lat` are metres along and across the road at s; the base sinks under the ground
   */
  const heroQueue: { s: number; place: () => void }[] = []
  const skyChunks: { group: THREE.Group; mid: number }[] = []
  const SKY_CHUNK_M = 2000
  /**
   * A cliff band (falaise, cingles) laid end to end along the route, `lat` metres to the side (wandering by `wander`), on the
   * landscape's own ground there, its face square to the road. One piece is 600 m long at k = 1
   */
  function band(shape: 'falaise' | 'cingles', lat: number, k: number, wander = 140, sink = 6, from = 0, to = track.total) {
    for (let s = from; s < to; s += 600 * k * (0.78 + rand() * 0.1)) {
      const d = lat + Math.sign(lat) * (vnoise(s / 1700, lat / 500) - 0.5) * 2 * wander
      const kk = k * (0.9 + rand() * 0.22)
      const hk = 0.85 + rand() * 0.35
      heroQueue.push({ s, place: () => {
        const a = side(s, d)
        const p = trackAt(track, s)
        const yaw = Math.atan2(-(p.x - a.x), -(p.z - a.z)) + (rand() - 0.5) * 0.08
        // Seated on the lowest ground under the piece (its ends, its foot, its back), so nothing floats
        const half = 300 * kk
        const sd = Math.sign(d)
        const y = Math.min(meshY(s - half, d), meshY(s, d), meshY(s + half, d), meshY(s, d - sd * 150 * kk), meshY(s, d + sd * 120 * kk))
        prop(shape, a.x, y - sink, a.z, kk, kk * hk, kk, '#ffffff', yaw)
      } })
    }
  }
  function heroAt(shape: Shape, s: number, ahead: number, lat: number, k: number, sink = 30, baseY?: number) {
    heroQueue.push({ s, place: () => placeHero(shape, s, ahead, lat, k, sink, baseY) })
  }
  function placeHero(shape: Shape, s: number, ahead: number, lat: number, k: number, sink: number, baseY?: number, fixed = false) {
    const p = trackAt(track, Math.min(track.total, s))
    const [tx, tz] = tangentAt(track, Math.min(track.total, s))
    const x = p.x + tx * ahead - tz * lat
    const z = p.z + tz * ahead + tx * lat
    // On the eastbound course, turn each near end away from the road.
    const yaw = fixed ? 0.51 * Math.sign(lat) : Math.atan2(-(p.x - x), -(p.z - z)) + (rand() - 0.5) * 0.3
    // A ridge placed several kilometres ahead of a bend can land on
    // another part of the road. Move the entire rotated footprint beyond
    // that stretch, allowing 100 m for the settlements on either side.
    let skylineZ=z
    if(site && HEROES.has(shape)){
      const geo=shapes[shape]
      if(!geo.boundingBox)geo.computeBoundingBox()
      const box=geo.boundingBox!
      const hw=k*Math.max(Math.abs(box.min.x),Math.abs(box.max.x))
      const hd=k*Math.max(Math.abs(box.min.z),Math.abs(box.max.z))
      const c=Math.abs(Math.cos(yaw)),sn=Math.abs(Math.sin(yaw))
      const reachX=hw*c+hd*sn+105,reachZ=hw*sn+hd*c+105
      let lo=Infinity,hi=-Infinity
      for(let j=0;j<track.n;j+=4){
        if(Math.abs(track.x[j]-x)>reachX)continue
        lo=Math.min(lo,track.z[j]-reachZ)
        hi=Math.max(hi,track.z[j]+reachZ)
      }
      // A bend can put the closest clear ground on the wrong side of a bay.
      if (fixed && lo < hi) skylineZ = lat < 0 ? Math.min(lo, z) : Math.max(hi, z)
      else if (z > lo && z < hi) skylineZ = z - lo < hi - z ? lo : hi
    }
    // An authored relief must not advance the scenery or crowd RNG.
    if (!fixed && monument === 'gt-portet' && shape === 'aiguilles') {
      // Layer slate ribs above the summer pastures. Keep the distant
      // crest below the top of the frame on the west approach.
      prop(shape, x, (baseY ?? p.y) - sink - 42, skylineZ, k, k * (0.78 + rand() * 0.12), k, '#ffffff', yaw)
      return
    }
    if (fixed) prop(shape, x, (baseY ?? p.y) - sink, skylineZ, k, k, k, '#ffffff', yaw, 0, 1)
    else prop(shape, x, (baseY ?? p.y) - sink, skylineZ, k, k * (0.9 + rand() * 0.2), k, '#ffffff', yaw)
  }
  function skyline() {
    const montserrat = stage === 'montserrat'
    const montseny = () => beech
    const end = track.total
    // Continuous cliff bands: the Jura falaise across the lake and round the cirque, the Catalan cingles in tiers
    if (jura && !inland) band('falaise', -950, 1.3, 160, 4)
    if (cirque && !nav) {
      band('falaise', -520, 1.1, 110, 6)
      band('falaise', 600, 1.2, 120, 6)
    }
    if (cingles) {
      band('cingles', 560, 1.15, 120, 8)
      band('cingles', -900, 1.4, 180, 10)
      band('cingles', 2400, 2, 300, 14)
    }
    if (limestoneCoast) band('cingles', 1500, 1.6, 250, 10)
    if (montseny()) band('cingles', -1800, 1.6, 300, 12)
    if (dales) band('falaise', 900, 0.5, 200, 3, 0, end)
    for (let s = 0; s < track.total + 1500; s += 1400 + rand() * 700) {
      const side = rand() < 0.5 ? -1 : 1
      if (uluru) {
        if (s < 1) {
          if (redCentre) heroAt('monolith', RUNOUT + 60, 2600, -730, 4.3, 32)
          else heroAt('monolith', track.total * .55, 0, -2800, 5.5, 6)
        }
        heroAt('red-dome', s, 2380, side * (1200 + rand() * 800), 1.56 + rand(), 8)
      } else if (outback) {
        heroAt('sandstone-rim', s, 2470, side * (1040 + rand() * 820), 2.26 + rand(), 8)
      } else if (jura && !inland) {
        // The falaise across the lake is laid as a band below
      } else if (dolomites) {
        // The towers ahead, close enough to fill the frame, more ranges behind
        heroAt('towers', s, 3400 + rand() * 900, side * (300 + rand() * 900), 1.8 + rand() * 0.4, -260)
        heroAt(rand() < 0.5 ? 'towers' : 'snowrange', s + 600, 4200 + rand() * 1200, -side * (900 + rand() * 1500), 2 + rand() * 0.6, 120)
      } else if (highAlps) {
        heroAt('aiguilles', s, 2900 + rand() * 900, side * (500 + rand() * 1100), 2 + rand() * 0.6, 60)
        heroAt('snowrange', s + 700, 4400 + rand() * 1200, -side * (900 + rand() * 1500), 2.6 + rand() * 0.6, 150)
      } else if (cirque || cingles) {
        // Their cliff bands are laid below
      } else if (ridgePass) {
        heroAt('snowrange', s, (foothills ? 3400 : 5200) + rand() * 1200, side * (800 + rand() * 1800), 2.6 + rand() * 0.8, foothills ? 25 : 120)
      } else if (jura) {
        if (rand() < 0.5) heroAt(foothills ? 'snowrange' : 'escarpment', s, 1600 + rand() * 900, side * (500 + rand() * 900), 1.2 + rand() * 0.5, 10)
      } else if (dales) {
        // Limestone scars on the fell sides
        if (rand() < 0.6) heroAt('escarpment', s, 1300 + rand() * 900, side * (400 + rand() * 800), 0.45 + rand() * 0.2, 8)
      } else if (montserrat) {
        heroAt('escarpment', s, 3200 + rand() * 900, side * (700 + rand() * 1400), 1.7 + rand() * 0.6, 20)
      } else if (beech) {
        heroAt('snowrange', s, (foothills ? 2700 : 5600) + rand() * 1000, side * (900 + rand() * 1600), 2.4 + rand() * 0.6, foothills ? 15 : 150)
      } else if (limestoneCoast) {
        // The Garraf's cingles are laid as a band below
      } else if (!coast) {
        heroAt(rand() < 0.5 ? 'towers' : 'snowrange', s, 3600 + rand() * 1500, side * (700 + rand() * 1500), 2 + rand() * 0.8, 60)
      }
    }
  }

  for (let s = 140; !city && s < track.total; s += 340 + rand() * 200) {
    if (outback) {
      // Isolated outcrops leave stretches of open red plain between ranges.
      if (rand() < .34) {
        const d = (rand() < .5 ? 1 : -1) * (480 + rand() * 230)
        const a = side(s, d)
        const k = .44 + rand() * .56
        prop(uluru ? 'red-dome' : 'sandstone-rim', a.x, meshY(s, d) - 6, a.z,
          k, k * (uluru ? 1.4 : .92), k, '#ffffff', rand() * 6)
      }
    } else if (inland) {
      for (let j = 0; j < 5; j++) {
        const a = side(s + j * 57, ridgePass ? -740 : 260)
        if (monument === 'gt-portet') {
          // Root the spurs in the pasture even on the downhill side.
          // Keep the same instances and random draws as the alpine kit.
          prop('crag', a.x, meshY(s + j * 57, 260) - 14, a.z, 58, 38 + 12 * Math.sin(s / 62 + j), 30,
            '#c9d2be', rand() * 0.9 - 0.45)
          continue
        }
        // Broad outcrops on the scarp, lower meadow spurs in the Apennines.
        const shoulder = ridgePass && foothills
        const rise = ridgePass ? 380 + rand() * 200 : 118
        const meadow = monument === 'gt-sibillini'
        const fold = .5 + .5 * Math.sin(s / 192 + j * .28)
        prop('crag', a.x, a.y - (ridgePass ? 260 : 10), a.z, shoulder ? 206 : 67,
          shoulder ? 235 + rise * (meadow ? .17 : .34) * fold : rise, shoulder ? 166 : 72,
          shoulder ? (meadow ? '#7a8559' : '#678173') : ridgePass ? '#979ca4' : '#4c6c56', rand() * 5)
      }
    } else if (jura) {
      const boat = side(s, -178 - rand() * 95)
      prop('sloop', boat.x, sea, boat.z, 0.84, 0.84, 0.84, '#ffffff', rand() * 2.4)
      const bluff = side(s, 145)
      for (let j = 0; j < 5; j++)
        prop('crag', bluff.x + j * 29, bluff.y + 14, bluff.z + rand() * 26, 33, 51 + rand() * 44, 34, '#c7c3ac', rand())
    } else if (dales) {
      if (s === 140 || rand() < 0.18) {
        const a = side(s, -105)
        // Each bay includes its left pier. The end abutments close the span.
        for (let j = -5; j <= 5; j++) prop('arch', a.x + j * 18, a.y - 8, a.z, 1, 1, 1, '#ffffff')
        for (const sign of [-1, 1]) prop('box', a.x + sign * 99, a.y - 10, a.z, 5, 46, 7, '#817665')
      }
    } else if (coast) {
      const { x, z } = side(s, -115 - rand() * 170)
      if (!beach && !limestoneCoast && (s === 140 || rand() < 0.25)) {
        const c = side(s + 20, -87)
        prop('crag', c.x, sea, c.z, 47, 21, 33, '#a67559')
        prop('beacon', c.x + 6, sea + 20, c.z, 1.36, 1.36, 1.36, '#ffffff')
      }
      prop('sloop', x, sea, z, 1.25, 1.25, 1.25, '#ffffff', Math.sin(s * 0.045) * 2.1)
      const a = side(s + 110, -760)
      // A broken blue-grey cape across the bay. Overlap the rock masses
      // along the horizon so distant stacks read as a continuous coastline.
      if (!beach && !limestoneCoast && Math.cos(s / 510) > -0.5) {
        const height = 48 + rand() * 83
        for (let j = 0; j < 4; j++) {
          const size = height * (1 - 0.18 * j)
          prop('crag', a.x + j * 110, sea - 9, a.z - j * 35, 155, size, 90, j < 2 ? '#8294a0' : '#9da6ac', rand() * 2)
        }
      }
    } else if (!stage.startsWith('cingles')) {
      const a = side(s, 210 + rand() * 145)
      // Opposite wall of the valley, framing the approach to each bend.
      const far = side(s + 410, -485)
      for (let j = 0; j < 8; j++) {
        const height = 190 + 125 * Math.sin(j * 0.54) + rand() * 88
        prop('crag', far.x + j * 51, far.y - 95, far.z + rand() * 120, 74, height, 94, '#d6a483', rand() * 6)
      }
      for (let j = -5; j <= 5; j++) {
        const radius = 27 + rand() * 35
        const height = 180 + rand() * 170 - Math.abs(j) * 19
        const x = a.x + j * 38
        const z = a.z + rand() * 80
        prop('crag', x, a.y, z, radius * 1.3, height, radius * 1.4, rand() < 0.5 ? '#e7b894' : '#dba07a', rand() * 6)
      }
    }
  }
  if (!city && !plain && !tarn) skyline()
  const outlook = monument && outlooks[monument]
  if (outlook && foothills) {
    const { station, forward, lateral, scale, seaLevel } = outlook
    const s = RUNOUT + ride.total * station
    heroQueue.push({
      s,
      place: () => placeHero('snowrange', s, forward, lateral, scale, 12, seaLevel ? sea : undefined, true),
    })
  }
  flush(root)
  heroQueue.sort((a, b) => a.s - b.s)
  for (let c = 0, i = 0; i < heroQueue.length; c++) {
    const group = new THREE.Group()
    group.userData.sky = true
    while (i < heroQueue.length && heroQueue[i].s < (c + 1) * SKY_CHUNK_M) heroQueue[i++].place()
    flush(group)
    root.add(group)
    skyChunks.push({ group, mid: (c + 0.5) * SKY_CHUNK_M })
  }

  // The regional landmarks sit on the same lateral profile as the terrain.
  const atGround = (s: number, d: number) => {
    const a = side(s, d)
    a.y += slope(s, d) - 0.09
    return a
  }
  function dressSector(start: number, end: number) {
    for (let s = start; s < end; s += 4) {
      if (dales && s % 132 < 112) {
        const d = Math.floor(s / 396) % 2 ? -5.3 : 5.3
        const a = atGround(s, d)
        const b = atGround(s + 4, d)
        const yaw = -Math.atan2(b.z - a.z, b.x - a.x)
        const span = Math.hypot(b.x - a.x, b.z - a.z)
        prop(s % 132 === 48 ? 'field-gate' : 'fell-wall', (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2,
          span / 4, .87 + Math.cos(s / 7) * .075, 1, '#e8e4d7', yaw, Math.atan2(b.y - a.y, span))
        if (s % 20 === 0) {
          const bush = atGround(s, d * 1.52)
          prop('gorse', bush.x, bush.y, bush.z, 1, 1.1, 1, '#ffffff', yaw)
        }
      } else if (outback && s % 32 === 0) {
        for (const sign of [-1, 1]) {
          const a = atGround(s, sign * 4.8)
          prop('box', a.x, a.y + 0.44, a.z, 0.12, 1.1, 0.13, '#fff8df')
          prop('box', a.x, a.y + 0.84, a.z, 0.13, 0.14, 0.14, '#bb4025')
        }
      }
      const d = (rand() < 0.5 ? -1 : 1) * (4.7 + rand() * (outback ? 11 : 1.6))
      const a = atGround(s, d)
      if (!outback && rand() < 0.5) prop('blooms', a.x, a.y, a.z, 1.4, 0.74 + rand() * 0.6, 1, '#ffffff', rand() * 6)
      else if (outback) prop('ironstone', a.x, a.y - .06, a.z, .72, .64, .75, '#ffffff', rand() * 6)
      else prop('rock', a.x, a.y, a.z, 0.58, 0.21 + rand() * 0.48, 0.6, 1, rand() * 6)
    }
    for (let s = start + 4; s < end; s += jura ? 4 + rand() * 6 : outback ? 14 + rand() * 24 : 17 + rand() * 31) {
      const d = (rand() < (jura ? 0.16 : 0.45) ? -1 : 1) * (6.6 + rand() * (jura ? 9 : 17))
      const a = atGround(s, d)
      const scale = 0.62 + rand() * 0.74
      prop(jura ? 'spruce' : outback ? 'gum' : 'broadleaf', a.x, a.y - 0.12, a.z, scale, scale, scale, rand() < 0.55 ? 1 : 2, rand() * 6)
    }
    if (jura) {
      for (let i = 0; i < 36; i++) {
        const s = start + rand() * (end - start)
        const a = atGround(s, 21 + rand() * 45)
        const scale = 0.82 + rand() * 0.78
        prop('spruce', a.x, a.y - 1, a.z, scale, scale, scale, 1, rand() * 6)
      }
      if (start % 640 === 0)
        for (let i = 0; i < 3; i++) {
          const a = atGround(start + 56 + i * 24, 16 + (i % 2) * 4)
          prop('chalet', a.x, a.y - 0.35, a.z, 1.25, 1.25, 1.25, '#ffffff', 0.25 + rand() * 0.45)
        }
      if (!inland && start % 640 === 320) {
        // A timber hay barn up the meadow, the herd grazing below it, a village tower beyond
        const b = atGround(start + 120, 30)
        const [tx, tz] = tangentAt(track, start + 120)
        prop('barn', b.x, b.y - 0.4, b.z, 1.1, 1.1, 1.1, '#ffffff', Math.PI - Math.atan2(tz, tx))
        for (let i = 0; i < 7; i++) {
          const c = atGround(start + 40 + rand() * 160, 10 + rand() * 22)
          prop('cow', c.x, c.y - 0.05, c.z, 1, 1, 1, '#ffffff', rand() * 6)
        }
        const t = atGround(start + 300, 70)
        prop('tower', t.x, t.y - 1, t.z, 1.15, 1.15, 1.15, '#ffffff', 0.4)
        for (let i = 0; i < 3; i++) {
          const h = atGround(start + 284 + i * 14, 62 + i * 9)
          prop('chalet', h.x, h.y - 0.4, h.z, 1, 1, 1, '#ffffff', 0.3 + rand() * 0.3)
        }
      }
    } else if (dales) {
      for (let j = 0; j < 2; j++) {
        for (let i = 0; i < 12; i++) {
          const s = start + 24 + j * 165 + rand() * 36
          const a = atGround(s, (j ? -1 : 1) * (7 + rand() * 12))
          prop('sheep', a.x, a.y - 0.04, a.z, 1.16, 1.16, 1.16, '#ffffff', rand() * 6)
        }
      }
      if (start % 640 === 0)
        for (let j = 0; j < 3; j++) {
          const a = atGround(start + 112 + j * 18, 24)
          const b = atGround(start + 116 + j * 18, 24)
          prop('cottage', a.x, a.y - .24, a.z, 1, 1 + .09 * j, 1, '#ffffff', -Math.atan2(b.z - a.z, b.x - a.x))
          for (const x of [-3, 0, 3]) for (const y of [1.4, 3.9]) prop('box', a.x + x, a.y + y, a.z - 3.04, 1.1, 1.36, 0.1, '#324556')
        }
    } else {
      // Spinifex in the sun, layered red ledges and isolated wind pumps.
      for (let i = 0; i < 108; i++) {
        const s = start + rand() * (end - start)
        const a = atGround(s, (i % 2 ? -1 : 1) * (5 + rand() * 39))
        const r = 0.34 + rand() * 0.8
        prop('rock', a.x, a.y, a.z, r, r * 0.79, r, rand() < 0.6 ? 3 : 2, rand() * 6)
      }
      if (start % 960 === 0) {
        const a = atGround(start + 85, -19)
        for (const sign of [-1, 1]) {
          prop('box', a.x + sign, a.y + 5, a.z, 0.22, 11, 0.22, '#604536', 0, sign * 0.15)
          prop('box', a.x, a.y + 5, a.z + sign, 0.22, 11, 0.22, '#604536', Math.PI / 2, sign * 0.15)
        }
        prop('box', a.x, a.y + 10.5, a.z, 2.2, 1.15, 1.1, '#c1b6a1')
        for (let i = 0; i < 16; i++) {
          const t = (i * Math.PI) / 8
          prop(
            'box',
            a.x - 1.25,
            a.y + 10.5 + Math.cos(t) * 2,
            a.z + Math.sin(t) * 2,
            0.58,
            2.48,
            0.21,
            i % 4 === 0 ? '#ab422c' : '#d7c8a9',
            Math.PI / 2,
            -t,
          )
        }
      }
    }
  }
  // Along-road coordinates keep the promenade, galleries and stonework
  // parallel to the local tangent, including the bends after the finish.
  function block(s: number, d: number, lift: number, w: number, h: number, depth: number, ink: string, shade?: number) {
    const p = side(s, d)
    const [tx, tz] = tangentAt(track, s)
    prop('box', p.x, p.y + lift, p.z, w, h, depth, ink, -Math.atan2(tz, tx), 0, shade)
  }

  // The concept frames' low dry-stone parapet: two staggered courses of pale blocks with
  // open joints, each block its own warm tone, a flat coping course on top
  const STONE = ['#e2c99a', '#d4b585', '#ead6ad', '#c9a878', '#dcc196']
  function parapet(start: number, end: number, d: number, tall = 1) {
    for (const course of [0, 1]) {
      let s = start + (course ? 0.55 : 0)
      while (s < end) {
        const len = 0.95 + rand() * 0.75
        const mid = Math.min(end, s + len / 2)
        const h = (course ? 0.36 : 0.44) * tall
        block(mid, d, (course ? 0.44 * tall + h / 2 : h / 2) - 0.05, len - 0.07, h - 0.05, 0.62, STONE[Math.floor(rand() * STONE.length)])
        s += len
      }
    }
  }

  function balconies(group: THREE.Group, trim: Prop[], start: number, end: number) {
    if (!trim.length) return
    const detail = new THREE.InstancedMesh(shapes.box, lit, trim.length)
    detail.name = 'Village balconies'
    trim.forEach((v, i) => {
      detail.setMatrixAt(i, v.matrix)
      detail.setColorAt(i, colour.set(v.colour as string))
    })
    group.add(detail)
    vergeBatches.push({ mesh: detail, mid: (start + end) / 2 - RUNOUT, reach: 275 })
  }

  // Bright, translucent fabric reads from either side even in the shade.
  const pennantCloth = maresme ? new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }) : null
  // Model the cable and flags together, one draw per stretch of promenade.
  function bunting(group: THREE.Group, start: number, end: number) {
    const xyz: number[] = [], rgb: number[] = []
    const inks = ['#fa5143', '#ffbe18', '#fff4dc', '#00a2a3', '#ffbe18']
    for (let s = start + 24; s < end; s += 64) {
      for (const sign of [-1, 1]) {
        block(s, sign * 5.42, 3.34, .095, 6.56, .095, '#264954', 1)
        block(s, sign * 5.42, 6.67, .18, .18, .18, '#eab252', 1)
      }
      const point = (t: number, drop = 0, wind = 0) => {
        const a = side(s + wind, 10.84 * (t - .5))
        return [a.x, a.y + 6.56 - 4.8 * t * (1 - t) - drop, a.z]
      }
      for (let j = 0; j < 17; j++) {
        const u = j / 17, v = (j + 1) / 17
        const a = point(u), b = point(v), c = point(u, .035), d = point(v, .035)
        xyz.push(...a, ...b, ...c, ...c, ...b, ...d)
        for (let i = 0; i < 6; i++) rgb.push(.09, .12, .14)
        const tip = point((u + v) / 2, .54, .16 + .14 * Math.sin(s + j))
        const l = point(u + .005), r = point(v - .005)
        xyz.push(...l, ...r, ...tip)
        colour.set(inks[(j + s) % inks.length])
        for (let i = 0; i < 3; i++) rgb.push(colour.r, colour.g, colour.b)
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
    group.add(new THREE.Mesh(geometry, pennantCloth!))
  }

  function promenade(group: THREE.Group, start: number, end: number) {
    const trim: Prop[] = []
    if (maresme) bunting(group, start, end)
    for (let s = start; s < end; s += 4) {
      // Pitch the paving between adjacent road samples so neither a
      // climb nor a descent opens transverse gaps between slabs.
      for (const [offset, width, lift, depth, colour] of [
        [-7.12, 6.1, 0, .21, '#d6bc9d'], [-4.26, .31, .12, .08, '#f4e3c7'], [5.26, 2.4, .01, .25, '#d5b59a'],
      ] as const) {
        const a = side(s, offset), b = side(s + 4, offset)
        const length = Math.hypot(b.x - a.x, b.z - a.z)
        prop('box', (a.x + b.x) / 2, (a.y + b.y) / 2 + lift, (a.z + b.z) / 2,
          length + .13, depth, width, colour, -Math.atan2(b.z - a.z, b.x - a.x), Math.atan2(b.y - a.y, length))
      }
      const beachClub = (s + 48) % 288 === 0
      if (beachClub) {
        const a = side(s + 8, -8)
        const [tx, tz] = tangentAt(track, s + 8)
        prop('xiringuito', a.x, a.y + .1, a.z, 1, 1, .83, '#ffffff', Math.atan2(tz, -tx))
        for (const [u, d] of [[4, -5.3], [9, -5.7], [12, -6.7]]) {
          const walker = side(s + u, d)
          prop('walker', walker.x, walker.y + .1, walker.z, 1, 1, 1, u === 4 ? '#b45634' : '#32777b', u)
        }
      }
      if (s % 96 === 16 && !beachClub) {
        for (const [step, offset] of [[1, -5.3], [3, -6.2]]) {
          const person = side(s + step, offset)
          prop('walker', person.x, person.y + .1, person.z, 1, 1, 1, step === 1 ? '#a86e40' : '#51818a', s * .03)
        }
      }
      if (s % 88 === 0) {
        const b = side(s, -114 - 37 * Math.sin(s / 152))
        prop('llaut', b.x, sea - .1, b.z, 1.15, 1.15, 1.15, '#ffffff', s * .03)
      }
      if (s % 16 === 0) {
        const a = side(s, -6.4)
        const k = 0.79 + rand() * 0.21
        prop('palm', a.x, a.y, a.z, k, k, k, '#4d8142', rand() * 6)
        if (beachClub) continue
        block(s + 6, -8, 0.57, 2.3, 0.16, 0.65, '#965238')
        for (const x of [-0.88, 0.88]) block(s + 6 + x, -8, 0.3, 0.12, 0.6, 0.55, '#374957')
      }
      if (s % 32 === 0) {
        const a = atGround(s, -17)
        prop('box', a.x, a.y + 1.1, a.z, 0.08, 2.4, 0.08, '#efe9ce')
        prop('roof', a.x, a.y + 2.35, a.z, 2.2, 0.81, 2.2, s % 64 ? '#f06948' : '#29818c', 0.7)
      }
    }
    const pastel = ['#ede2c9', '#d2a07b', '#d9b677', '#98b7ad', '#f2eddb']
    for (let s = start + 7; s < end - 7; s += 14) {
      if (s % 470 > 335 || rand() < 0.12 || (monument && s > sight - 110 && s < sight + 45)) continue
      const floors = 2 + Math.floor(rand() * 3)
      const h = 3.2 * floors
      block(s, 10.8, h / 2 - 0.35, 12, h + 1, 7.6, pastel[Math.floor(rand() * pastel.length)])
      block(s, 10.8, h + 0.24, 12.6, 0.35, 8.3, '#fff4db')
      for (let f = 0; f < floors; f++) {
        const y = 1.55 + f * 3.2
        for (const j of [-3.6, 0, 3.6]) block(s + j, 6.87, y, 1.72, 2.14, 0.24, '#27525a')
        block(s, 6.4, y - 1.04, 10.6, 0.2, 1.56, '#fff6db')
        block(s, 5.69, y - 0.32, 10.4, 0.09, 0.1, '#294154')
      }
      const awning = rand() < .5 ? '#ad5140' : '#387976'
      block(s, 6, 2.77, 9.2, .29, 2.04, awning)
      if (maresme) {
        // Keep small details in one nearby batch and align them with the building.
        const wall = side(s, 0)
        const [tx, tz] = tangentAt(track, s)
        const add = (x: number, z: number, y: number, w: number, height: number, depth: number, ink: string) => {
          obj.position.set(wall.x + tx*x - tz*z, wall.y + y, wall.z + tz*x + tx*z)
          obj.rotation.set(0, -Math.atan2(tz, tx), 0)
          obj.scale.set(w, height, depth)
          obj.updateMatrix()
          trim.push({ matrix: obj.matrix.clone(), colour: ink, shade: 1 })
        }
        // Window surrounds and sills on the exposed gable ends.
        for (let j = 0; j < floors; j++) {
          const y = 1.65 + j * 3.2
          for (const sign of [-1, 1]) for (const z of [8.8, 12.6]) {
            add(sign * 6.03, z, y, .13, 1.92, 1.57, '#fff3d4')
            add(sign * 6.11, z, y, .08, 1.69, 1.34, '#32646b')
            add(sign * 6.14, z, y - .96, .34, .15, 1.81, '#fff3d4')
          }
        }
        for (let j = -7; j <= 7; j++)
          add(j * .61, 4.96, 2.66, .61, .48, .1, j % 2 ? awning : '#fff3d4')
        for (let f = 1; f < floors; f++) {
          const y = 1.55 + f * 3.2
          for (let i = -6; i <= 6; i++) add(i * .85, 5.69, y - .64, .055, .65, .07, '#28404a')
          for (const x of [-3.6, 0, 3.6]) {
            for (const sign of [-1, 1]) add(x + sign * 1.16, 6.77, y, .49, 2.08, .19, '#437775')
            add(x, 6.73, y, .08, 2.06, .12, '#fff0d4')
            if ((s + f + x) % 4 < 2) {
              add(x, 5.55, y - .48, 1.57, .33, .36, '#aa5035')
              add(x, 5.55, y - .25, 1.64, .24, .38, '#468144')
              for (const k of [-.54, 0, .54]) add(x + k, 5.42, y - .12, .32, .19, .29, '#f44966')
            }
          }
        }
      }
      if (s % 5 < 2) {
        const shrub = side(s + 3.4, 5.42)
        prop('margallo', shrub.x, shrub.y + .1, shrub.z, .83, .91, .84, '#ffffff', s)
      }
      houses++
    }
    balconies(group, trim, start, end)
  }

  function limestone(start: number, end: number) {
    // Hilltop watch house and a tall cypress group above the first inlet.
    if (start % 960 === 0) {
      const centre = start + 173
      const p = atGround(centre, 30)
      prop('casa_torre', p.x, p.y - 0.4, p.z, 1.3, 1.8, 1.3, '#ffffff', 0.2)
      for (let i = 0; i < 4; i++) {
        const c = atGround(centre - 10 - i * 4, 29 + i % 2)
        prop('cypress', c.x, c.y - 0.4, c.z, 1.2, 1.28 + i % 2 * 0.35, 1.2, '#42633a', i)
      }
    }
    if (start % 960 === 0) {
      for (let i = 0; i < 3; i++) {
        const p = atGround(start + 184 + i * 18, 40)
        prop(i === 1 ? 'casa_torre' : 'locanda', p.x, p.y - 1, p.z, 1, 1.2, 1, '#fff4df', 0.18 * i)
      }
    }
    for (let s = start; s < end; s += 4) {
      if (s % 8 === 0) {
        const tuft = side(s, -3.58)
        prop('blooms', tuft.x, tuft.y - 0.06, tuft.z, 0.32, 0.55, 0.23, '#f4c655', rand() * 6)
        for (let i = 0; i < 3; i++) {
          const p = atGround(s + i * 2, 20 + i * 13 + rand() * 8)
          const r = 2.8 + rand() * 3.7
          prop('rock', p.x, p.y + 0.45, p.z, r, r * 0.71, r, i % 2 ? 1 : 2, rand() * 6)
        }
      }
      if (s % 12 === 0) {
        const shrub = atGround(s, -6.4)
        prop('rock', shrub.x, shrub.y + 0.34, shrub.z, 1.81, 1.52, 1.35, s % 36 ? 1 : 2, rand() * 6)
      }
      const gallery = s % 1440 >= 400 && s % 1440 < 416
      const tunnel = s % 1440 >= 416 && s % 1440 < 482
      // The Grand Tour coast has open fan zones and villages on both verges.
      const covered = !town && (gallery || tunnel)
      const left = side(s - 2, -3.98)
      const right = side(s + 2, -3.98)
      const dx = right.x - left.x
      const dz = right.z - left.z
      const len = Math.hypot(dx, dz)
      prop('parapet', (left.x + right.x) / 2, (left.y + right.y) / 2, (left.z + right.z) / 2,
        len / 4, 1, 1, '#ffffff', -Math.atan2(dz, dx), Math.atan2(right.y - left.y, len))
      if (covered) {
        block(s, 5.32, 1.38, 4.62, 3.6, 1.42, '#998672')
        block(s, 5.28, 3.22, 4.72, 0.21, 1.69, '#d6c6ab')
      } else {
        const verge = atGround(s, 5.52)
        const r = 0.38 + rand() * 0.84
        prop('rock', verge.x, verge.y, verge.z, r, r * 0.87, r, s % 12 ? '#ddbc9f' : 1, rand() * 6)
        if (s % 12 === 0) {
          const flowers = atGround(s, 4.64)
          prop('blooms', flowers.x, flowers.y, flowers.z, 1, 0.8, 1, '#fff3d2', rand() * 6)
        }
        // Uneven groves leave long, unobstructed windows onto the sea.
        if (s % 44 === 36 || (s % 84 === 0 && s % 44 < 15)) {
          const p = atGround(s, 5.34)
          const k = 0.74 + rand() * 0.16
          prop('parasol', p.x, p.y - 0.21, p.z, k, k, k, rand() < 0.5 ? 2 : 1, -1.6 + rand() * 0.38)
        }
        if (s % 196 === 0) {
          const p = atGround(s, -5.85)
          prop('parasol', p.x, p.y - 0.24, p.z, 0.93, 1.15, 0.93, 2, rand() * 6)
        }
      }
      if (covered) {
        block(s, 5.4, 4.7, 4.66, 4.3, 1.72, '#746559')
        block(s, 0, 6.68, 4.7, 1.28, 12.5, '#817363')
        block(s, -4.98, 3.2, tunnel && s % 12 ? 4.62 : 0.96, 6.6, 1.17, '#cabba2')
        block(s, 0, 6, 0.35, 0.18, 1.5, '#ffdb84')
        if (s % 8 === 0) {
          const p = side(s, 0)
          prop('crag', p.x, p.y + 10, p.z, 7.3, 8, 7, '#c5b7a3', rand())
          const a = side(s, 7)
          prop('crag', a.x, a.y + 11, a.z, 6, 16, 5, '#ab9e8d', rand())
        }
      }
      if (!covered && s % 8 === 0) {
        // Stagger broken scree and scrub on the sunlit terraces.
        for (let j = 0; j < 3; j++) {
          const d = 6.55 + j * 2.8 + rand()
          const p = atGround(s + rand() * 4, d)
          const r = 1.65 + 1.17 * j
          prop('rock', p.x, p.y - 0.32, p.z, r, r * (0.9 + rand() * 0.95), r, j === 1 ? '#d69d64' : '#f1d0a6', rand() * 6)
          const bush = atGround(s - 2, d + 2)
          prop('rock', bush.x, bush.y + 0.45, bush.z, 1.45, 1.24, 1.7, rand() < 0.6 ? 1 : 2, rand() * 6)
        }
        if (s % 16 === 0 && s % 1440 < 1380 && Math.sin(s / 94) > -.67) {
          const a = side(s, 9.7)
          const [tx, tz] = tangentAt(track, s)
          prop('rockcut', a.x, a.y - .35, a.z, .91, .65 + Math.sin(s / 89) * .28, .94,
            '#ffffff', Math.atan2(tz, -tx))
        } else {
          const a = side(s, 15.5)
          prop('crag', a.x, a.y, a.z, 5.6, 13 + 6 * Math.sin(s / 67), 5.6, '#dbad74', rand() * 6)
        }
        if (s % 56 === 0) {
          const palm = atGround(s, 5.86)
          prop('margallo', palm.x, palm.y, palm.z, 1.05, 1, 1, '#ffffff', s)
        }
        const b = atGround(s, 9.84)
        prop('rock', b.x, b.y - 1.45, b.z, 2.85, 3.65, 2.7, rand() < 0.5 ? '#eac595' : '#c99066', rand() * 6)
        if (s % 24 === 0) {
          const pine = atGround(s, 25 + rand() * 7)
          prop('parasol', pine.x, pine.y - 0.75, pine.z, 1.24, 1.1, 1.24, 1, rand() * 6)
        }
      }
    }
  }

  function uplands(start: number, end: number) {
    const pass = corridor?.tourmaletStation
    if (pass !== undefined && start < pass + 160 && end > pass - 92) {
      // Low scrub gathers in pockets along the two cut banks. Anchor
      // each plant to the rendered triangle and leave the café apron open.
      for (let i = 0; i < 95; i++) {
        const u = (i < 41 ? -92 + i * 1.69 : 41 + (i - 41) * 2.14) + 3.2 * Math.sin(i * 0.53)
        const s = pass + u
        if (s < start || s >= end) continue
        const d = 8.48 + 1.25 * Math.cos(i * 1.65)
        const size = 0.36 + 0.27 * Math.sin(i * 1.89) + 0.16 * Math.cos(i * 0.66)
        const rock = surface(s, d)
        const plant = surface(s + 0.79, d - 1.33)
        const r = 0.26 + size
        const k = 0.21 + size * 0.49
        place('rock', rock.x, rock.y - 0.1, rock.z, r, r, r, i % 3 ? '#686b5c' : '#97927d', i, 0, 0.93)
        place('gorse', plant.x, plant.y - 0.08, plant.z, k, k, k, i % 3 ? '#879635' : '#566331', i, 0, 0.96)
      }
    }
    for (let s = start; s < end; s += 8) {
      const highFinish = (monument === 'gt-zoncolan' || monument === 'gt-bobbio' || monument === 'gt-portet') &&
        s > finish - 234 && s < finish + 160
      const treeline = highFinish || (pass !== undefined && s > pass + 35 && s < pass + 300)
      for (const sign of [-1, 1]) {
        const d = sign * (7.5 + rand() * 4)
        // Keep the summit above the treeline. The spruce stands sit
        // down in the bowl, on the actual triangles of the hillside.
        const p = treeline ? surface(s, -118 + 4 * d + 25 * Math.sin(s / 19)) : atGround(s, d)
        const k = 0.7 + rand() * 0.7
        if (gardena) {
          // Leave windows between small stands of spruce along the valley edge.
          const cluster = vnoise(s / 48, sign * 2.71)
          if (cluster > (sign < 0 ? .42 : -.15)) {
            const offset = sign * (13 + rand() * 14)
            const a = side(s, offset)
            prop('spruce', a.x, meshY(s, offset) - .24, a.z, k, k * 1.08, k, 1, rand() * 6)
          }
          if (sign < 0 && s % 24 === 0) {
            block(s, -4.13, .39, .16, .86, .16, '#f4eee2')
            block(s, -4.13, .69, .18, .2, .18, '#232933')
            block(s, -4.13, .7, .19, .08, .097, '#fbb541')
          }
        } else if (ridgePass) {
          if (sign > 0) {
            // Vary the skyline without shifting the seed used by the rest of the stage.
            const h = 4 + rand() * 6
            const yaw = rand()
            const scale = broadcast ? .64 + .43 * Math.sin(s * .082) : 1
            if (foothills) {
              const [tx, tz] = tangentAt(track, s)
              const tall = monument === 'gt-colombier'
              const lift = tall ? .68 + .27 * Math.sin(s * .063) : .32 + .22 * Math.sin(s * .043)
              prop('scree', p.x, p.y-.51, p.z, 5.7 + yaw, h*lift, 2.2, '#ffffff',
                -Math.atan2(tz, tx) + (yaw-.5)*.24)
            } else prop('scree', p.x, p.y, p.z, 3, h * scale, 3, '#bdb8ae', yaw)
          }
          else {
            block(s, -4.6, 0.39, 0.18, 1, 0.18, '#666c6d')
            block(s, -4.6, 0.7, 8.75, 0.26, 0.17, '#d7dfdb')
          }
        } else if (falls && sign > 0 && !town?.street(s,10)) {
          const high = 13 + 3 * Math.sin(s / 22)
          // Reuse the same two random draws (rotation, then shade if placed).
          // Changing the bank must not move any of the later race furniture.
          const turn = rand()
          if (bankStyle) {
            const [tx, tz] = tangentAt(track, s)
            const f = bankFeature(bankStyle, s, turn)
            prop(f.shape, p.x, p.y - f.sink, p.z, f.width, f.height, f.depth, f.tint,
              -Math.atan2(tz, tx) + (turn - .5) * .28)
          } else prop('crag', p.x, p.y, p.z, 3.5, high, 3.5, '#747762', turn)
          if ((s + 132) % 192 < 16 && !town) {
            for (let j = 0; j < 5; j++) {
              const step = s + j * 1.45
              const lift = high * (0.32 + rand() * 0.07)
              block(step, 5.98, lift, 1.68, lift * 2, 0.64, j % 2 ? '#c1e9ed' : '#79bbbf')
              for (let k = 0; k < 3; k++) {
                const b = side(step + rand(), 5 + rand() * 0.7)
                prop('rock', b.x, b.y + 0.24, b.z, 0.69, 0.25 + 0.6 * rand(), 0.46, k ? '#e5f9f8' : '#638383')
              }
            }
            block(s + 2.8, 5.3, 0.12, 8.5, 0.39, 2.1, '#407e83')
          }
        } else {
          prop(beech ? 'beech' : 'spruce', p.x, p.y - 0.25, p.z, k, k * (pinewood ? 1.39 : 1), k, beech && rand() > 0.45 ? 2 : 1, rand() * 6)
        }
        if (!ridgePass && !gardena && s % 16 === 0) {
          const offset = sign * (19 + rand() * 29)
          const b = treeline ? surface(s, -184 + offset + 26 * Math.cos(s / 15)) : atGround(s, offset)
          prop(beech ? 'beech' : 'spruce', b.x, b.y - 0.5, b.z, 1.4, 1.67, 1.4, 1, rand() * 6)
        }
      }
      if (ridgePass && s % 32 === 0) {
        block(s, 4.42, 1.42, 0.13, 3, 0.13, '#d64629')
        block(s, 4.42, 2.28, 0.14, 0.6, 0.14, '#fffbea')
      }
      if (pinewood && s % 144 === 0) {
        for (let i = 0; i < 3; i++) block(s, 5.7, 0.35 + i * 0.5, 5.8, 0.46, 1.55 - i * 0.38, '#914a2e')
      }
    }
  }

  // The concept frames are full: tufts and shrubs all along the verges, groves in the middle
  // distance and dots of trees on the far hills. Species and density by region
  const FLORA: Record<string, { mid: Shape[]; shrub: Shape[]; far: Shape; tufts: number; groves: number; farN: number }> = {
    coast: { mid: ['parasol', 'holm-oak', 'olive', 'cypress'], shrub: ['garrigue', 'shrub'], far: 'holm-oak', tufts: 1, groves: 5, farN: 70 },
    massif: { mid: ['holm-oak', 'parasol', 'cypress', 'broadleaf'], shrub: ['garrigue', 'shrub'], far: 'holm-oak', tufts: 1, groves: 6, farN: 80 },
    jura: { mid: ['fir', 'jura-spruce', 'spruce', 'broadleaf'], shrub: ['shrub', 'hedge'], far: 'fir', tufts: 1.2, groves: 5, farN: 90 },
    dales: { mid: ['broadleaf', 'poplar'], shrub: ['hedge', 'shrub'], far: 'broadleaf', tufts: 1.3, groves: 3, farN: 40 },
    outback: { mid: ['ghost-gum-far'], shrub: ['saltbush', 'spinifex'], far: 'ghost-gum-far', tufts: .64, groves: 3, farN: 23 },
  }
  const flora = highAlps || gardena
    ? { mid: ['wind-larch', 'fir', 'arolla'] as Shape[], shrub: ['dwarf-pine', 'gneiss'] as Shape[], far: 'fir' as Shape, tufts: .83, groves: 3, farN: 48 }
    : FLORA[style]
  const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)]
  const vergeSites: MeadowSite[] = []
  // Keep the original site eligibility and random draws. Only move a
  // stone after the scatter has accepted it, before the sector is packed.
  // The outer crowd row can reach six metres from the centreline.
  function bankStone(s: number, d: number, width: number, height: number, depth: number, burial: number, yaw: number) {
    const a = side(s, d)
    const matrix = prop('boulder', a.x, meshY(s, d) - burial, a.z, width, height, depth, boulderInk, yaw)
    if (!matrix || !townIndex || !climbs || Math.abs(d) > 22) return
    const stone = shapes.boulder
    if (!stone.boundingSphere) stone.computeBoundingSphere()
    const sphere = stone.boundingSphere!
    const radius = (sphere.radius + Math.hypot(sphere.center.x, sphere.center.z)) * Math.max(width, depth)
    const clearance = 7.1 + radius
    // The true shoulder can be much narrower than its track offset
    // around a hairpin. Check the other arm too, and avoid the van pitches.
    // At the mouth of a tunnel or beside a village the whole
    // cross section may be reserved. Try nearby sites on the same bank.
    for (const shift of [0, -4, 4, -10, 10, -20, 20]) {
      const along = Math.max(0, Math.min(track.total, s + shift))
      for (let offset = Math.max(clearance, Math.abs(d)); offset <= 28; offset += 1.5) {
        const across = Math.sign(d) * offset
        if (!onLand(across)) continue
        const p = surface(along, across)
        if (townIndex.distanceToLine(p.x, p.z, clearance).d < clearance ||
            !canScatter('boulder', p.x, p.z, height)) continue
        matrix.setPosition(p.x, p.y - burial, p.z)
        return
      }
    }
  }

  function fill(farGroup: THREE.Group, start: number, end: number) {
    // Verge tufts, both sides, thick by the road
    if (!limestoneCoast && !beach)
      for (let s = start; s < end; s += 1.6 / flora.tufts) {
        for (const sign of [-1, 1]) {
          const d = sign * (4.55 + Math.pow(rand(), 2) * 5)
          if (tossa && start % 960 === 0 && d > 0) continue
          if (!onLand(d) && Math.abs(d) > 5.2) continue
          const station = s + rand()
          const a = side(station, d)
          const k = 0.7 + rand() * 0.7
          if (town?.street(station,d)||corridor?.inside(station)||urban?.inside(station)||nav?.intensity(station)) continue
          if (meadow && !outback && Math.abs(d) > 5.5 && onLand(d) && k > .91 && a.y + ride.baseAlt < 2420) {
            const wave = Math.sin(station * .14 + sign * 2)
            const petals = wave < -.25 ? '' : alpine || dales ? '#b9a2df' : coast ? '#eb7657' : wave > .65 ? '#fff1cb' : '#f5cb70'
            vergeSites.push({ x: a.x, y: meshY(station, d), z: a.z, petals })
          }
          prop(outback ? 'spinifex' : 'tuft', a.x, meshY(s, d) - 0.04, a.z, k, k * (0.8 + rand() * 0.6), k, outback ? 3 : 2, rand() * 6)
        }
      }
    // Shrubs from the verge up the slope
    for (let s = start; s < end; s += 2.4 + rand() * 3) {
      const sign = rand() < 0.5 ? -1 : 1
      const d = sign * ((maresme ? 15.5 : 5.5) + Math.pow(rand(), 1.6) * 30)
      if (gardena && Math.abs(d) < 8) continue
      if (tossa && start % 960 === 0 && d > 0 && d < 16) continue
      if (!onLand(d) || (limestoneCoast && d > 0)) continue
      const a = side(s, d)
      const k = 0.6 + rand() * 0.9
      const shrub = maresme ? 'garrigue-far' : highAlps && a.y + track.baseAlt > 2120 ? 'gneiss' : pick(flora.shrub)
      prop(shrub, a.x, meshY(s, d) - 0.15, a.z, k, k * (0.7 + rand() * 0.5), k, shrub === 'spinifex' ? 3 : shrub === 'gneiss' ? '#9a9392' : rand() < 0.5 ? 1 : 2, rand() * 6)
    }
    // Boulders: a few big ones by the road, more scattered up the meadow
    if (boulders)
      for (let s = start; s < end; s += (4 + rand() * 7) / boulders) {
        const sign = rand() < 0.5 ? -1 : 1
        const d = sign * (6 + Math.pow(rand(), 1.4) * 70)
        if (!onLand(d) || (gardena && Math.abs(d) < 8)) continue
        const k = (Math.abs(d) < 12 ? 0.9 : 1.2) * (0.8 + Math.pow(rand(), 2) * 2.6)
        bankStone(s, d, k * 1.1, k * (0.75 + rand() * 0.4), k, k * 0.15, rand() * 6)
      }
    // The big ones right by the road, in twos and threes on the uphill verge (the alpine frames' roadside)
    if (boulders >= 0.6)
      for (let s = start; s < end; s += 22 + rand() * 30) {
        const sign = rand() < 0.75 ? 1 : -1
        const n = 1 + Math.floor(rand() * 3)
        for (let i = 0; i < n; i++) {
          const ss = s + i * (2.5 + rand() * 3)
          const d = sign * ((gardena ? 10 : 6.4) + rand() * 7)
          if (!onLand(d)) continue
          const k = 1.3 + rand() * 1.9
          bankStone(ss, d, k * 1.15, k * (0.7 + rand() * 0.35), k, k * 0.2, rand() * 6)
        }
      }
    // The Garraf headland: dense dark scrub and stone pine clumps over the pale rock
    if (limestoneCoast)
      for (let i = 0; i < 230; i++) {
        const ss = start + rand() * (end - start)
        const d = 14 + Math.pow(rand(), 0.8) * 230
        const a = side(ss, d)
        const k = 1.8 + rand() * 2.2
        const scrub = rand() < .8
        const distant = d > 32
        const kind = scrub ? distant ? 'garrigue-far' : 'garrigue' : distant ? 'parasol-far' : 'parasol'
        prop(kind, a.x, meshY(ss, d) - .5, a.z, k, k * .8, k, rand() < .5 ? '#5d703c' : '#737f42', rand() * 6)
      }
    // Groves in the middle distance
    for (let g = 0; g < flora.groves; g++) {
      const s0 = start + rand() * (end - start)
      const sign = rand() < (coast ? 0.85 : 0.5) ? 1 : -1
      const d0 = sign * (16 + rand() * 110)
      const kind = pick(flora.mid)
      const n = 4 + Math.floor(rand() * 9)
      for (let i = 0; i < n; i++) {
        const s = s0 + (rand() - 0.5) * 40
        const d = d0 + (rand() - 0.5) * 30
        if (!onLand(d) || Math.abs(d) < (maresme ? 16 : 8) || (limestoneCoast && d > 0 && d < 40)) continue
        const a = side(s, d)
        const k = (kind === 'cypress' || kind === 'poplar' ? 0.9 : 1) * (0.75 + rand() * 0.6)
        if (highAlps && a.y + track.baseAlt > 2000 + 80 * Math.sin(s / 240)) continue
        prop(maresme ? 'parasol-far' : kind, a.x, meshY(s, d) - 0.4, a.z, k, k * canopyScale(a.x, a.z), k, rand() < 0.6 ? 1 : 2, rand() * 6)
      }
    }
    // Small copses along field edges, using the distant oak model.
    // Keep an independent seed so new trees cannot move a spectator.
    if (dales && biome && !nav) {
      const row = seeded(397 + start)
      for (const sign of [-1, 1]) {
        const d0 = sign * (63 + row() * 125)
        const s0 = start + (end - start) * (.2 + row() * .52)
        const bend = row() * .63 - .32
        for (let i = 0; i < 11; i++) {
          const s = s0 + i * 7 + row() * 3
          const d = d0 + (s - s0) * bend + row() * 6
          const k = .48 + row() * .55
          const a = side(s, d)
          const y = meshY(s, d)
          if (s > end || y < sea + 1 || Math.abs(y - meshY(s, d + 4)) > 2.8) continue
          prop('oak-far', a.x, y - .32, a.z, k * 1.14, k, k, 1, row() * 6, 0, .78 + row() * .42)
        }
      }
    }
    // Dots of trees on the far hills, big enough to read, kept in view to 1.6 km
    for (let i = 0; i < flora.farN; i++) {
      const s = start + rand() * (end - start)
      const sign = rand() < (coast ? 0.9 : 0.5) ? 1 : -1
      const d = sign * (130 + Math.pow(rand(), 1.3) * 800)
      if (!onLand(d)) continue
      const a = side(s, d)
      const y = meshY(s, d)
      if (y < sea + 2) continue
      const k = 1.6 + rand() * 1.4
      if ((highAlps || gardena) && y + track.baseAlt > 2080) continue
      prop(tossa || maresme ? 'parasol-far' : flora.far, a.x, y - 1, a.z, k, k, k, rand() < 0.6 ? 1 : 2, rand() * 6)
    }
    if (gardena) {
      // Place dark stands below the pass in the existing low-detail tree batch.
      const grove = seeded(start + 177)
      for (let j = 0; j < 6; j++) {
        const station = start + grove() * (end - start)
        const offset = -110 - grove() * 410
        for (let i = 0; i < 13; i++) {
          const s = station + (grove() - .5) * 90
          const d = offset + (grove() - .5) * 62
          const a = side(s, d)
          const k = 1.1 + grove() * 1.62
          prop('fir', a.x, meshY(s, d) - .8, a.z, k, k, k, '#205841', grove() * 6)
        }
      }
      if (start % 960 === 0) hamlet(start + 236, -65, 10, 'chalet')
    }
    if (town && start % 960 === 320) landmarks(start)
    if (meadow) {
      const houses = [...batch.entries()].filter(([k]) => ['cottage', 'house', 'chalet', 'locanda', 'casa_torre'].includes(k))
      const nearHomes = (x: number, z: number) => houses.some(([, list]) => list.some(({ matrix: m }) =>
        (m.elements[12] - x) ** 2 + (m.elements[14] - z) ** 2 < 42 ** 2))
      countrySites(vergeSites, track, start, end, () => true, nearHomes, (x, z, s, d) => {
        if (town?.street(s,d) || corridor?.inside(s) || urban?.inside(s) || nav?.intensity(s) || !onLand(d) || Math.abs(d) < 6.35) return null
        const y = meshY(s, d)
        if (Math.abs(meshY(s, d + 1.4) - meshY(s, d - 1.4)) > .23 || y < sea + .6) return null
        for (const [k, list] of batch) {
          if (k === 'tuft' || k === 'blooms') continue
          if (list.some(({ matrix: m }) => Math.abs(m.elements[12] - x) < 3 && Math.abs(m.elements[14] - z) < 3)) return null
        }
        return y
      }, jura || dales, jura ? 'jura' : dales ? 'dales' : alpine ? 'alps' : outback ? 'outback'
        : beach || limestoneCoast ? 'catalunya' : '')
    }
    flush(farGroup, (start + end) / 2 - RUNOUT)
  }

  // The skyline of the concept frames: a village round its bell tower up the far slope, a
  // chapel or castle on a summit ahead, a stone bridge over the lake
  function hamlet(s: number, d: number, n: number, kind: 'house' | 'chalet', tower = true) {
    if (meshY(s, d) < sea + 2) return
    const mountain = site && !circuit && s >= 60 && s <= track.total - 60 && (alpine || ridgePass || beech || pinewood)
    if (mountain) {
      const plot = villageSite(s, d, track.total, sea + 2, surface)
      s = plot.s
      d = plot.d
    }
    const plotGround = mountain ? surface : (s: number, d: number) => ({ ...side(s, d), y: meshY(s, d) })
    const centre = plotGround(s, d)
    if (tower) prop('tower', centre.x, centre.y - 1.5, centre.z, 1.3, 1.3, 1.3, '#ffffff', rand() * 6)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand() * 0.5
      const r = 14 + rand() * 22 + (i % 3) * 8
      const ss = s + Math.cos(a) * r
      const dd = d + Math.sin(a) * r * 0.8
      const p = plotGround(ss, dd)
      const k = kind === 'house' ? 1 + rand() * 0.3 : 1.1
      prop(kind, p.x, p.y - 0.8, p.z, k, k * (0.8 + rand() * 0.5), k, '#ffffff', rand() * 6)
      if (i % 2 === 0) {
        const t = plotGround(ss + 6, dd + 5)
        prop(kind === 'house' ? 'cypress' : 'broadleaf', t.x, t.y - 0.5, t.z, 1.2, 1.2, 1.2, 1, rand() * 6)
      }
    }
  }
  function landmarks(start: number) {
    if (outback) return
    const kind = jura || dales ? 'chalet' : 'house'
    if (limestoneCoast) {
      // A white village spilling down the headland ahead, a chapel above it
      hamlet(start + 260, 70, 12, 'house')
      hamlet(start + 120, 260, 4, 'house')
      return
    }
    if (beach) return hamlet(start + 200, 180, 10, 'house')
    const sideSign = coast ? 1 : jura && !inland ? -1 : rand() < 0.5 ? -1 : 1
    // On a lake the village sits on the far shore, in view across the water
    hamlet(start + 180, jura && !inland ? -(640 + rand() * 60) : sideSign * (190 + rand() * 120), 10 + Math.floor(rand() * 6), kind)
    // A chapel or castle keep on a summit further off
    const d = sideSign * (520 + rand() * 260)
    hamlet(start + 400, d, 3, kind)
    if (jura && !inland) {
      // A long stone bridge across the lake's far arm
      const a = side(start + 120, -330)
      const [tx, tz] = tangentAt(track, start + 120)
      for (let j = -6; j <= 6; j++) prop('arch', a.x + tx * j * 9.5, sea - 2.5, a.z + tz * j * 9.5, 0.55, 0.55, 0.55, '#ffffff', -Math.atan2(tz, tx))
    }
    if (coast && !beach) {
      const c = side(start + 300, -140)
      prop('crag', c.x, sea - 4, c.z, 40, 24, 30, '#d9c3a0', rand())
      prop('beacon', c.x + 4, sea + 19, c.z, 1.4, 1.4, 1.4, '#ffffff')
    }
  }

  const deerRoad = jura || dales ? townIndex ?? new RouteIndex(track) : null
  function clearing(s: number) {
    if (!deerRoad || s > track.total - RUNOUT || s < RUNOUT) return
    const [tx, tz] = tangentAt(track, s)
    for (const d of [11, 17, -14]) {
      const pair = [s, s + 3].map(at => ({ ...side(at, d), y: meshY(at, d) }))
      if (pair.some(({ x, z, y }, i) => {
        if (y + track.baseAlt > 1990 || (jura && !inland && y < sea + 1) || deerRoad.distanceToLine(x, z, 16).d < 8) return true
        const at = s + i * 3
        if (Math.abs(meshY(at, d + .5) - meshY(at, d - .5)) > .17) return true
        for (const [k, list] of batch) {
          const pad = k === 'blooms' || k === 'tuft' ? 0 : ['cottage', 'barn', 'chalet', 'tower', 'box'].includes(k) ? 10 : 2
          if (pad && list.some(({ matrix: m }) => Math.abs(m.elements[12] - x) < pad && Math.abs(m.elements[14] - z) < pad)) return true
        }
        return false
      })) continue
      pair.forEach(({ x, y, z }, i) => {
        const k = i ? .72 : 1
        const m = new THREE.Matrix4().makeRotationY(Math.atan2(-tz, tx) + (i ? 2.45 : .78) * Math.sign(d))
        m.scale(new THREE.Vector3(k, k, k)).setPosition(x, y, z)
        batch.set(i ? 'fawn' : 'roe', [{ matrix: m, colour: '#ffffff', shade: 1 }])
      })
      break
    }
  }

  // The straight approaches leave open ground between the road and the gums.
  const wildlife = redCentre ? grazingGroups(root, painted,
    Array.from({ length: Math.floor(ride.total / 1920) }, (_, i) => ({
      s: RUNOUT + 86 + i * 1920, d: i % 2 ? 8.5 : -8.5,
      sample: (s, d) => {
        const a = side(s, d)
        const [tx, tz] = tangentAt(track, s)
        return { x: a.x, z: a.z, y: meshY(s, d), yaw: Math.atan2(-tz, tx) }
      },
    }))) : null

  function placeStation(group: THREE.Group, start: number) {
    for (const [name, along, d, turn] of [
      ['station-house', 169, 20, Math.PI], ['rain-tank', 156, 20, 0], ['windpump', 144, 14, -.88],
    ] as const) {
      const s = start + along
      const a = side(s, d)
      const [tx, tz] = tangentAt(track, s)
      const building = new THREE.Mesh(rideModel(name), painted)
      building.position.set(a.x, meshY(s, d) - .15, a.z)
      building.rotation.y = turn - Math.atan2(tz, tx)
      building.userData.caster = true
      group.add(building)
    }
    for (let s = start + 112; s < start + 223; s += 5) {
      if (s > start + 165 && s < start + 180) continue
      const d = 9
      const y = meshY(s, d) - side(s, d).y
      block(s, d, y + .5, .15, 1.16, .15, '#654731', 1)
      if (s < start + 222 && s !== start + 162)
        for (const h of [.46, .92]) block(s + 2.5, d, y + h, 5.05, .06, .06, '#95775c', 1)
    }
  }

  const centres: number[] = []
  const callers: { s: number; x: number; y: number; z: number; index: number }[] = []
  const extraStops = broadcast && !(ridgePass || tossa || gardena || maresme || redCentre)
  const catalan = tossa || maresme || limestoneCoast || beech || cingles || stage === 'montserrat'
  const fans = broadcast ? [alpineFan('flag', catalan ? 'catalonia' : gardena ? 'italy' : 'france'), alpineFan('clap'), alpineFan('wave')] : []
  const crowdBatches: { mesh: THREE.InstancedMesh; mid: number }[] = []
  function alpineSector(group: THREE.Group, start: number, end: number) {
    // Separate seed keeps the route, rocks and all existing vegetation stable.
    const pick = seeded(start + 1317)
    const plant = (shape: Shape, s: number, d: number, scale: number, ink: string) => {
      const a = side(s, d)
      obj.position.set(a.x, meshY(s, d) - .025, a.z)
      obj.rotation.set(0, pick() * Math.PI * 2, 0)
      obj.scale.setScalar(scale)
      obj.updateMatrix()
      if (!batch.has(shape)) batch.set(shape, [])
      batch.get(shape)!.push({ matrix: obj.matrix.clone(), colour: ink, shade: .83 + pick() * .28 })
    }
    // Leave open stretches between clusters so flowers don't form a continuous stripe.
    for (let s = start; s < end; s += 3 + pick() * 5) {
      const d = 4.5 + pick() * 1.65
      const petals = pick() < .35 ? '#ffebc1' : '#ffc134'
      for (let j = 0; j < 4; j++) {
        const at = Math.min(end, s + pick() * 2.8)
        const offset = d + pick() * .86
        plant('tuft', at, offset, .61 + pick() * .78, j % 2 ? '#53873b' : '#87a943')
        if (j === 0 || j === 2) plant('blooms', at, offset, .75 + pick() * .45, petals)
      }
      if (pick() < .35) plant('shrub', s, 6.8 + pick() * 3, .46 + pick() * .72, '#477a39')
    }
    // The treeline behind the rail needs a distinct silhouette at middle distance.
    for (let s = start; s < end; s += 55 + pick() * 45) {
      for (let i = 0; i < 4; i++) {
        plant('fir', Math.min(end, s + pick() * 24), -19 - pick() * 40, .65 + pick() * 1.12, '#2d6246')
      }
    }
    // Keep the taller trees in small stands, with windows onto the valley.
    const grove = seeded(start + 378)
    for (let s = start + 8; s + 12 < end; s += 42 + grove() * 30) {
      for (let j = 0; j < 3; j++) {
        const d = -10 - 9 * grove()
        const at = s + j * 4
        const a = side(at, d)
        const scale = .42 + grove() * .52
        obj.position.set(a.x, meshY(at, d) - .21, a.z)
        obj.rotation.set(0, grove() * 6, 0)
        obj.scale.set(scale, scale * 1.15, scale)
        obj.updateMatrix()
        if (!batch.has('fir')) batch.set('fir', [])
        batch.get('fir')!.push({ matrix: obj.matrix.clone(), colour: '#285e43', shade: .8 + grove() * .4 })
      }
    }
    supporters(group, start, end, pick)
  }
  function supporters(group: THREE.Group, start: number, end: number, pick: () => number) {
    const shirts = ['#ffcc11', '#7231b4', '#1d9eef', '#f65937', '#00ac78', '#fe7292', '#f7efe0']
    const poses = [[1, 2], [0, 1, 2, 1, 2], [2, 1, 0], [1, 2, 1, 2], [2, 0, 1, 2]]
    const crowds = fans.map(({ geometry }) => {
      const mesh = new THREE.InstancedMesh(geometry, painted, 6)
      mesh.count = 0
      mesh.userData.caster = true
      return mesh
    })
    const paved = maresme || (tossa && start % 960 === 0)
    for (let base = start + 48; base + 5 < end; base += 128) {
      const index = centres.length
      const sideSign = (extraStops || gardena || maresme || redCentre) && index % 2 === 0 ? -1 : 1
      const lineup = poses[(index * 3 + 1) % poses.length]
      const centre = base + 1.9
      centres.push(centre - RUNOUT)
      for (const [j, pose] of lineup.entries()) {
        const crowd = crowds[redCentre && pose === 0 ? 2 : pose]
        const s = centre + (j - (lineup.length - 1) / 2) * 1.42 + (pick() - .5) * .32
        const d = sideSign * (4.65 + pick() * (maresme ? .45 : paved ? 1.23 : .69))
        const a = side(s, d)
        const [tx, tz] = tangentAt(track, s)
        obj.position.set(a.x, paved ? a.y + (maresme ? .12 : .09) : meshY(s, d) - .01, a.z)
        const turn = .66 + pick() * .74
        obj.rotation.set(0, (sideSign === 1 ? turn : Math.PI - turn) - Math.atan2(tz, tx), 0)
        const scale = .84 + pick() * .25
        obj.scale.set(scale * (.91 + pick() * .2), scale, scale)
        obj.updateMatrix()
        crowd.setMatrixAt(crowd.count, obj.matrix)
        crowd.setColorAt(crowd.count++, colour.set(shirts[Math.floor(pick() * shirts.length)]))
        if (j === Math.floor(lineup.length / 2) && (extraStops || gardena || maresme || redCentre || index % 3 === 1)) {
          callers.push({ s: s - RUNOUT, x: a.x, y: obj.position.y + scale * 1.58, z: a.z, index })
        }
      }
    }
    for (const mesh of crowds) {
      if (!mesh.count) { mesh.dispose(); continue }
      crowdBatches.push({ mesh, mid: (start + end) / 2 - RUNOUT })
      group.add(mesh)
    }
  }

  // Modular urban blocks, with an open plaza around the landmark. The window
  // rows share one instanced draw with the cornices, lamps and pavement.
  function boulevard(start: number, end: number) {
    const slate = region === 'paris' ? '#495364' : '#9d4c32'
    const walls = region === 'toulouse' ? ['#d58a70', '#e69370', '#c86e54']
      : region === 'paris' ? ['#ece0c8', '#e9d2b2', '#f7eacd'] : ['#db9862', '#ecc995', '#eab297']
    const ink = '#304455'
    for (let s = start + 10; s < end; s += 20) {
      for (const sign of [-1, 1]) {
        const d = sign * 17
        // On the two forks dress the continuous outside pavement only.
        // On the inside of a turn, leave the swept path of the other road free.
        if (circuit) {
          if (s > avenue - 74) continue
          if (junction(s, 70)) {
            const outer = s < hillEntry || s > hillExit + circuit.hillLap ? -1 : 1
            if (sign !== outer || Math.abs(s - hillEntry - circuit.hillLap) < 14) continue
          }
        }
        if (urban?.inside(s) || corridor?.inside(s)) continue
        if (plan && Math.abs(s-sight)<145) continue
        if (district && paris && s>sight-790 && s<sight+126) continue
        const plaza = (!paris && sign === bank && s > sight - 108 && s < sight + 36) ||
          (paris && sign > 0 && s > towerS - 300 && s < towerS + 80)
        const height = 13 + Math.floor(rand() * 3) * 3
        const wall = walls[Math.floor(rand() * walls.length)]
        const [tx, tz] = tangentAt(track, s)
        const yaw = -Math.atan2(tz, tx)
        const grade = Math.atan2(trackAt(track, s + 10).y - trackAt(track, s - 10).y, 20)
        const walk = side(s, sign * 8)
        prop('box', walk.x, walk.y - .24, walk.z, 20.9, .7, 8, '#cfc0a7', yaw, grade)
        if (plaza) {
          // Frame the open square with gardens and a second row of rooftops.
          // Keep the tower's silhouette clear from the approaching road.
          const park = side(s, sign * 38)
          prop('box', park.x, park.y - 1.48, park.z, 23, 3, 50, '#86a24c', yaw, grade)
          for (const offset of [26, 74]) {
            if ((sign === bank && offset < 50 && Math.abs(s - sight) < 82) || (paris && Math.abs(s - towerS) < 70)) continue
            const tree = side(s, sign * offset)
            prop('broadleaf', tree.x, tree.y, tree.z, 1, .95, 1, 1, yaw)
          }
          const back = side(s, sign * 110)
          prop('box', back.x, back.y + height / 2 - 2, back.z, 23, height + 4, 17, wall, yaw)
          prop('box', back.x, back.y + height + 1, back.z, 23, 2, 17, slate, yaw)
        }
        if (!plaza && (circuit || s % 160 !== 10)) {
          block(s, d, height / 2 - 1, 20.2, height + 2, 10, wall)
          block(s, d, height + 1.25, 20.4, 2.5, 9.4, slate)
          block(s + 5, d, height + 3, 1.3, 2, 1.3, wall)
          for (const y of [4, height - 3, height]) block(s, sign * 11.8, y, 20.3, .32, 1.2, '#fff0d3')
          for (let i = -2; i <= 2; i++) {
            const bay = s + 3.8 * i
            block(bay, sign * 11.9, 1.8, 3.2, 3.6, .35, i%2 ? '#456479' : '#2d4856')
            block(bay, sign * 11.66, 2.82, 3.07, .12, .14, '#f0d7b4')
            block(bay, sign * 11.66, 1.44, .1, 2.9, .14, '#a08d75')
            for (let y = 5.5; y < height; y += 3)
              block(s + 3.8 * i, sign * 11.9, y, 1.5, 2.1, .4, rand() < .13 ? '#ffdb91' : ink)
          }
          block(s, sign * 11, 3.6, 16, .32, 2.2, sign === 1 ? '#a34032' : '#2c7267')
          // A shop window, projecting sign and outdoor tables use this
          // building's own tangent, avoiding gaps at the corners of blocks.
          const index = Math.floor(s / 20) + (sign + 1)
          const accent = region === 'toulouse' ? '#4a728e' : region === 'milano' ? '#276556'
            : paris ? '#9a373a' : '#688352'
          const detail = (u:number, offset:number, lift:number, w:number, h:number, depth:number, ink:string) => {
            const p=side(s, sign*offset)
            prop('box',p.x+tx*u,p.y+lift+u*Math.tan(grade),p.z+tz*u,w,h,depth,ink,yaw,0,1)
          }
          // Regional rooflines and deep reveals above the shop awnings.
          if (region === 'toulouse') {
            for (const j of [-7.6,-3.8,0,3.8,7.6]) {
              detail(j,11.58,6.65,2.4,.29,.54,'#edd5a7')
              detail(j,11.58,4.46,2.28,.22,.59,'#eccda7')
              detail(j,11.57,5.55,.09,2.07,.15,'#a8b8b2')
            }
            detail(0,11.52,height-.42,20,.23,.49,'#b65542')
          } else if (region === 'milano') {
            for(const x of [-9.55,-5.7,5.7,9.55]){
              detail(x,11.61,height/2+1.94,.62,height-4,.75,'#e1c798')
              detail(x,11.58,height-1,1.15,.62,.81,'#f1deb3')
            }
            detail(0,11.21,4.54,12.41,.27,1.8,'#f1dbb9')
            for (const y of [5.06,5.53]) detail(0,10.43,y,12.28,.11,.14,ink)
            for(let i=-6;i<=6;i++) detail(i,10.43,5.03,.08,.96,.08,ink)
          } else if (region === 'roma') {
            detail(0,11.58,height-.61,20.36,.41,.92,'#edc78d')
            for (let i=-2;i<=2;i++){
              detail(i*3.8,11.62,6.79,2.52,.31,.89,'#ffdea6')
              for(const side of [-1,1])detail(i*3.8+side*1.1,11.52,height-3,.6,2.27,.25,'#4e6448')
            }
          }
          if (index % 3 !== 2) {
            // Painted shutters, a stone sill and a window box.
            const bay=index%2===0 ? -3.8 : 3.8
            for(const x of [bay-1.19,bay+1.19])
              detail(x,11.67,5.55,.77,2.24,.23,accent)
            detail(bay,11.42,4.52,2.24,.17,.86,'#fff0d3')
            detail(bay,11.19,4.79,1.8,.4,.36,'#a24e35')
            for (const x of [bay-.58,bay,bay+.58])
              detail(x,11.17,5.07,.5,.24,.41,index%3 ? '#dc4752' : '#f6bc4c')
          }
          if (index % 4 === 1 || index % 4 === 2) {
            const cafe = index % 4 === 1
            const trim = cafe ? '#e5c37c' : '#9ad9ac'
            detail(-8.51,10.96,3.54,.12,.17,2.31,ink)
            detail(-8.51,10.33,2.81,.16,1.15,1.15,accent)
            detail(-8.51,10.33,2.81,.2,.17,.79,trim)
            detail(-8.51,10.33,2.81,.2,.74,.18,trim)
            for(const bay of [-5.7,4.1]){
              const p=side(s+bay,sign*9.35)
              if(cafe){
                // Small bistro table and bentwood seats.
                detail(bay,9.43,.55,.13,.91,.13,ink)
                detail(bay,9.43,1.01,.92,.1,.97,'#fff3d3')
                for(const j of [-1,1]){
                  detail(bay+.89*j,9.43,.49,.5,.16,.53,accent)
                  detail(bay+1.12*j,9.43,.61,.09,.97,.56,accent)
                  detail(bay+.74*j,9.43,.33,.09,.44,.49,ink)
                }
              }else{
                prop('pot',p.x,p.y+.13,p.z,1.19,1.3,1.19,'#ffffff',yaw,0,1)
                const q=side(s+bay+1.23,sign*8.01)
                prop('walker',q.x,q.y+.12,q.z,1,1,1,bay>0?trim:accent,yaw+sign*1.1,0,1)
              }
            }
          }
          if (paris) {
            // Mansard dormers, wrought-iron balcony rails and striped café blinds.
            for (const j of [-7, -3.5, 0, 3.5, 7]) {
              block(s + j, sign * 11.9, height + 1, 1.6, 1.6, 1.6, wall)
              block(s + j, sign * 11, height + 1, 1, 1.2, .15, ink)
              block(s + j, sign * 11, 3.6, .86, .36, 2.3, '#fff3d4')
            }
            for (const y of [4.9, height - 2.1]) block(s, sign*11.2, y, 20, .14, .16, ink)
          }
          houses++
        }
        if (!plaza) {
          const tree = side(s, sign * 7.8)
          prop(region === 'roma' ? (s%40===10?'cypress':'parasol') : region === 'madrid' ? 'poplar' : 'broadleaf', tree.x, tree.y, tree.z, .84, 1.18, .84, 1, rand() * 6)
        }
        if (sign === bank && Math.abs(s + 8 - sight) < 74) continue
        if (paris && s % 60 === 10) {
          for (const [i, colour] of ['#264d93', '#fffbed', '#c53632'].entries())
            block(s + 8, sign * (6.1 + i * .48), 4, .1, 1.1, .49, colour)
        }
        block(s + 8, sign * 5.7, 2.5, .15, 5, .15, ink)
        block(s + 8, sign * 5.7, 5.1, .55, .8, .55, '#fff2bf')
        block(s + 8, sign * 5.7, 5.55, .74, .17, .74, ink)
      }
    }
  }

  // The wine roads have rows of vines on the climbing bank, with trellises
  // following the actual terrain rather than floating above the terraces.
  function vineyard(start: number, end: number) {
    for (let s = start; s < end; s += 4) {
      if (town?.street(s,10)) continue
      for (let d = 8; d <= 29; d += 5) {
        const p = atGround(s, d)
        prop('box', p.x, p.y + .6, p.z, .16, 1.36, .16, '#714335')
        prop('rock', p.x, p.y + 1.25, p.z, 2.45, .68, .87, d % 2 ? '#74943a' : '#93ad40')
      }
    }
  }

  const span = 320
  const blocks: [number, number][] = []
  for (let s = 0; s < Math.min(track.total, avenue); s += span) {
    const end = Math.min(track.total, s + span, avenue)
    if (s < hillEntry) blocks.push([s, Math.min(end, hillEntry)])
    if (end > hillExit) blocks.push([Math.max(s, hillExit), end])
  }
  for (const [start, end] of blocks) {
    const group = new THREE.Group()
    const farGroup = new PlacementGroup()
    far.add(farGroup)
    sectors.push({ group, mid: start + span / 2, far: farGroup })
    root.add(group, farGroup)
    if (!city && !(urban?.inside(start) && urban.inside(end)) && !(monument==='gt-chambord' && end>sight-990)) fill(farGroup, start, end)
    town?.space.begin()
    if (!nav || !nav.intensity(start+160)) town?.dress(start, end,
      circuit ? s => !!junction(s, 45) : corridor?.inside, climbs?.banners.pennant)
    corridor?.render(group,start,end)
    crossing?.render(start,end,surface)
    nav?.render(start,end)
    climbs?.dress(group, start, end)
    if (monument) {
      if(site && !city && start>=RUNOUT && start<finish)tourFields({
        stage:monument, start, end:Math.min(end,finish), motif:site.motif, altitude:track.baseAlt, mountain:alpine,
        coast:coast || (jura && !inland), surface,
        open:(s,d)=>onLand(d) && Math.abs(s-sight)>180 && !town?.street(s,d) && !urban?.inside(s)
          && !corridor?.inside(s) && !nav?.intensity(s) && !crossing?.shade(s,d),
        place:(shape,x,y,z,w,h,depth,ink,yaw,lean)=>{
          if(townIndex && townIndex.nearest(x,z,9).d<6.2)return
          prop(shape,x,y,z,w,h,depth,ink,yaw,lean,.96)
        },
      })
      urban?.render(start,end)
      if (monument==='gt-chambord'||monument==='gt-portet') stageCrossings(monument,track,finish,start,end,place,shift)
      if (wineRoad && start % 960 === 0) vineyard(start, end)
      district?.render(group,start,end)
      if (start <= sight && sight < end) disposeFans=localSupporters(group,monument,track,sight,place)
      if (plan && masonry && start <= sight && sight < end) {
        const mesh = new THREE.Mesh(landmarkModel(monument), masonry)
        mesh.name = monument
        mesh.scale.setScalar(plan.scale)
        mesh.position.set(centre.x, centre.y + level, centre.z)
        const right=bank*(limestoneCoast?-1:1)>0
        const turn=plan.facade*Math.PI/180
        mesh.rotation.y = right ? turn-Math.PI : -turn
        if (summit && Math.abs(plan.bankM) < 14) {
          const [sx, sz] = tangentAt(track, sight)
          mesh.rotation.y -= Math.atan2(sz, sx)
        }
        mesh.userData.caster = true
        group.add(mesh)
        if (monument!=='gt-chambord') disposePlace=stagePlace(group,plan,track,sight,limestoneCoast,side,meshY,place)
      }
      if (quay && start <= towerS && towerS < end) {group.add(quay.tower);quay.render()}
      if (city) {
        boulevard(start, end)
        flush(group)
        continue
      }
    }
    if(!monument){
      if (broadcast && ridgePass) alpineSector(group, start, end)
      if (redCentre && (start - RUNOUT) % 1920 === 0) {
        placeStation(group, start)
        supporters(group, start, end, seeded(start + 531))
      }
      if (tossa || gardena || maresme || (extraStops && (start - RUNOUT) % (span * 4) === 0)) supporters(group, start, end, seeded(start + 531))
    }
    if (beach || limestoneCoast || inland) {
      if (beach) promenade(group, start, end)
      else if (limestoneCoast) limestone(start, end)
      else uplands(start, end)
      flush(group, (start + end) / 2 - RUNOUT)
      continue
    }
    if (stage === 'clairvaux') {
      for (let s = start + 10; s < end; s += 20) {
        const p = atGround(s, -7.3)
        prop('broadleaf', p.x, p.y, p.z, 0.86, 1.12, 0.85, 2, rand() * 5)
      }
      for (let i = 0; i < 6; i++) {
        const p = atGround(start + 36 + i * 18, 12.5)
        prop('chalet', p.x, p.y - 0.21, p.z, 1, 1, 1, '#ffffff', rand() * 0.4)
      }
    }
    if (!town && stage === 'tossa' && start % 960 === 0) {
      for (let j = 0; j < 4; j++) {
        const s = start + 56 + j * 22
        const a = side(s, 22)
        prop('box', a.x, a.y + 6, a.z, 11, 28, 11, '#b78251')
        for (const i of [-4, 0, 4]) block(s + i, 17, 20.7, 1.6, 2, 1.8, '#d8ac71')
        for (let i = 0; i < 5; i++) block(s + i * 4, 19, 3, 5, 23, 3, '#c39464')
      }
    }
    if (jura && !inland) parapet(start, end, -4.75)
    if (jura || outback || dales) {
      dressSector(start, end)
      if (start % 960 === 0) clearing(start + 178 + 72 * Math.cos(start * .017))
      flush(group, redCentre ? (start + end) / 2 - RUNOUT : undefined)
      continue
    }
    const street = tossa && start % 960 === 0
    parapet(start, end, -4.75, tossa ? .8 : 1)
    if (street) {
      // Pitch the limestone pavement with the street, leaving the race lane clear.
      for (let s = start; s < end; s += 4) {
        const a = side(s, 6.32), b = side(s + 4, 6.32)
        const length = Math.hypot(b.x - a.x, b.z - a.z)
        prop('box', (a.x+b.x)/2, (a.y+b.y)/2 - .04, (a.z+b.z)/2, length + .05, .26, 4.65,
          '#e2c29b', -Math.atan2(b.z-a.z, b.x-a.x), Math.atan2(b.y-a.y, length))
      }
    }
    for (let s = start; s < end; s += 4) {
      const d = 8 + rand() * 27
      const a = side(s, d)
      const r = Math.min(d - 4.8, 1.4 + rand() * Math.min(5, d * 0.37))
      if (!street && (s - start) % 12 === 0)
        prop('crag', a.x, a.y + slope(s, d) - r * 0.15, a.z, r, r * 1.5, r, coast ? '#c78762' : '#cb916b', rand() * 6)
      if (street) continue
      for (let j = 0; j < 3; j++) {
        const b = side(s + rand() * 3, (rand() > 0.3 ? 1 : -1) * (4.38 + rand() * 0.65))
        if (j === 0) prop('blooms', b.x, b.y - 0.05, b.z, 1.5, 0.65 + rand(), 1, '#ffffff', rand() * 3)
        else prop('rock', b.x, b.y, b.z, 0.54, 0.12 + rand() * 0.32, 0.42, rand() < 0.18 ? 3 : 1, rand() * 3)
      }
    }
    for (let s = start + 1; s < end; s += 3 + rand() * 9) {
      const d = rand() < 0.17 ? -5.7 : 6 + rand() * 10
      if (street && d > 0) continue
      const a = side(s, d)
      const y = a.y + slope(s, d)
      const h = 5 + rand() * 7
      const tree = coast || rand() < 0.35 ? 'parasol' : 'spruce'
      const scale = h / (tree === 'parasol' ? 9 : 11)
      prop(tree, a.x, y - 0.15, a.z, scale, scale, scale, rand() < 0.33 ? 2 : 1, rand() * 6)
    }
    // Small groups break up the bare hillside between the road and the ridge.
    for (let j = 0; j < 36; j++) {
      const s = start + rand() * (end - start)
      const d = (coast || j % 2 === 0 ? 1 : -1) * (22 + rand() * 61)
      const a = side(s, d)
      const h = 3 + rand() * 5
      prop('rock', a.x, a.y + slope(s, d) - h * 0.6, a.z, h, h * 1.35, h, 1, rand() * 6)
    }
    if (coast && start % 960 === 0) {
      // A whitewashed fishing village along the road, the boats moored in the bay below it
      const trim: Prop[] = []
      let houseIndex = 0
      for (let s = start + 20; !town && s < Math.min(end, start + 300); s += 10 + rand() * 4) {
        const [tx, tz] = tangentAt(track, s)
        const a = atGround(s, 9.6 + rand() * 0.8)
        const k = 0.9 + rand() * 0.25
        prop('house', a.x, a.y + (street ? .06 : -.3), a.z, k, k * (0.85 + rand() * 0.45), k, '#ffffff', Math.PI - Math.atan2(tz, tx))
        if (street) frontage(obj.matrix, houseIndex++, (matrix, colour) => trim.push({ matrix, colour, shade: 1 }))
      }
      balconies(group, trim, start, end)
      for (let i = 0; i < 9; i++) {
        const b = side(start + 30 + rand() * 260, -26 - rand() * 90)
        prop('boat', b.x, sea - 0.55, b.z, 1, 1, 1, '#ffffff', rand() * 6)
      }
    }
    // Whitewashed coastal hamlets and hillside chapels, with inset shutters.
    if (!town && !coast && start % 960 === 0) {
      for (let i = 0; i < 5; i++) {
        const s = start + 75 + i * 16
        const { x, y, z } = side(s, 15)
        const h = i === 2 ? 18 : 7 + rand() * 5
        prop('box', x, y + h / 2, z, 8, h, 7, coast ? '#fff1cf' : '#dba370')
        prop('roof', x, y + h + 1.4, z, 6.7, 3, 5.9, '#aa4933')
        for (let j = -1; j <= 1; j++) {
          prop('box', x + j * 2.3, y + h - 2, z - 3.52, 0.96, 1.75, 0.1, '#254857')
          prop('box', x - 4.02, y + h - 2, z + j * 2, 0.1, 1.75, 0.88, '#254857')
        }
        if (i === 2) {
          prop('box', x, y + h + 4, z, 0.3, 4, 0.3, '#544139')
          prop('box', x, y + h + 5, z, 2.4, 0.28, 0.3, '#544139')
        }
      }
    }
    flush(group, (start + end) / 2 - RUNOUT)
  }
  let avenueGroup: THREE.Group | undefined
  if (circuit && cityRoads) {
    // Give each fork a continuous skyline across the open space.
    // The branch angles vary with the duration, so clear the footprint
    // of every street on the actual resampled track.
    for (const mid of [hillEntry, hillExit]) {
      const group = new THREE.Group()
      const origin = trackAt(track, mid)
      for (let i=0; i<26; i++) {
        const yaw = 2*Math.PI*i/26, dx = Math.sin(yaw), dz = Math.cos(yaw)
        const x = origin.x + 98*dx, z = origin.z + 98*dz
        if (cityRoads.nearest(x,z,24).d < 21) continue
        const roof = origin.y + 18 + i%3*3
        place('box',x,roof-23,z,25,46,16,i%2 ? '#f2e4cc' : '#ddcab2',yaw)
        place('box',x,roof+1.6,z,25.1,3.2,16.3,'#485260',yaw)
        for (const u of [-9,-6,-3,0,3,6,9]) {
          for (let y=2; y<30; y+=3)
            place('box',x-8*dx+u*dz,roof-y,z-8*dz-u*dx,1.52,2.1,.4,'#58636b',yaw)
        }
        place('broadleaf',x-16*dx,origin.y,z-16*dz,1.63,1.82,1.63,1,yaw)
      }
      root.add(group)
      sectors.push({ group, mid, far:new THREE.Group() })
      flush(group)
    }
    avenueGroup = new THREE.Group()
    avenueGroup.name = 'Champs-Élysées'
    root.add(avenueGroup)
    champsElysees(trackAt(track, finish), circuit, place, cityRoads, climbs?.banners.drape)
    climbs?.banners.flush(avenueGroup)
    flush(avenueGroup)
  }
  climbs?.finish()
  let ridgeCover: RidgeCover | undefined
  if (shadowFrustum) {
    const batches: THREE.InstancedMesh[] = []
    root.traverse(o => {
      if (o instanceof THREE.InstancedMesh && (o.userData.stageBatch || o.name === 'summit-fans')) batches.push(o)
    })
    for (const mesh of batches) {
      if (mesh.name === 'summit-fans') contacts.register(mesh, false)
      if (mesh.name === 'summit-fans' || mesh.name === 'fan' || mesh.name === 'walker') mesh.renderOrder = -.125
      // All of these props are expressed in the instance buffer. The
      // batch itself stays at identity while the sector can still move.
      mesh.matrixAutoUpdate = false
      const landform = HEROES.has(mesh.name)
      // Only a continuous, static terrain grid can hide a distant cliff.
      // Other landforms still get individual camera bounds.
      const cliff = mesh.name === 'falaise' && offsets === OFFSETS && !updateTerrain && !circuit
      if (cliff) {
        const shoulder = dales ? 260 : -260
        ridgeCover ??= new RidgeCover(ground, offsets.length, offsets.indexOf(0), offsets.indexOf(shoulder))
      }
      clipBatch(mesh, shadowFrustum, casters, landform, cliff ? ridgeCover : undefined)
    }
  }
  // Paris can see the other lap at the junction. Keep both branches in
  // its distance checks. Elsewhere only visit sectors within reach.
  const ranges = sectors.map(sector => ({
    ...sector,
    near: crossing && Math.abs(sector.mid - crossing.station) <= 160 ? 980
      : quay && Math.abs(sector.mid - towerS) < 161 ? 1030
      : nav && Math.abs(sector.mid - nav.station) < 161 ? 865
      : monument === 'gt-chambord' && Math.abs(sector.mid - sight) < 161 ? 1220 : 560,
  }))
  const farReach = maresme ? 680 : limestoneCoast ? 1100 : 1600
  const inView = stageWindow(ranges, row => Math.max(row.near, farReach), row => {
    row.group.visible = row.far.visible = false
  })
  // Seasonal repaint writes visibility on all flower clumps, even distant ones.
  let flowerRevision = 0
  const verges = stageWindow(vergeBatches, row => row.reach, row => { row.mesh.visible = false })
  const crowds = stageWindow(crowdBatches, () => 280, row => { row.mesh.visible = false })
  meadow?.set(root, vergeSites)
  return {
    ridgeCover,
    stageAudience: circuit && climbs
      ? (s: number) => climbs.audienceAt(s + (s + RUNOUT >= hillEntry && s + RUNOUT < hillExit ? circuit.hillLap : 0))
      : climbs?.audienceAt,
    stands: site && shadowFrustum ? stageStands(
      track, RUNOUT, standGround,
      { model: shapes.fan, material: village.material('cheering', painted) },
      { model: shapes.walker, material: village.material('clapping', painted) },
      shadowFrustum, casters, climbs?.mountAudience,
      typeof setting === 'object' ? setting.landmark : undefined, circuit, town?.settle,
    ) : undefined,
    callerAt: (s: number) => callers.find(c => Math.abs(c.s - s) < 38),
    roadsideCrowd: (s: number) => crowdProximity(s, centres),
    // At the exposed ledge the chase boom eases out towards the parapet.
    // The rider remains in the frame and steering still controls the view.
    chaseFrame(s: number) {
      const smooth = THREE.MathUtils.smoothstep
      const local=crossing?.frame(s+RUNOUT) ?? corridor?.frame(s+RUNOUT)
      if(local)return local
      if(tarn){
        const u=s+RUNOUT-sight
        const k=smooth(u,-236,-181)*(1-smooth(u,-94,-28))
        if(k>0) return { yaw:k*(.23+.14*smooth(u,-182,-95)), pitch:.053*k, back:.4*k, up:.72*k, side:0 }
      }
      if(quay) {
        const u=s+RUNOUT-towerS
        const weight=smooth(u,-485,-330)*(1-smooth(u,-83,18))
        if(weight>0) return {back:0, up:0, side:0, yaw:weight*(.11+.30*smooth(u,-284,-74)), pitch:weight*.126}
      }
      if(nav) {
        const u=s+RUNOUT-nav.station
        const first=smooth(u,-428,-367)*(1-smooth(u,-296,-240))
        const lower=smooth(u,-233,-170)*(1-smooth(u,-119,-57))
        const weight=first+lower
        if(weight>0) return {back:weight*1.72, up:weight*2.89, side:weight*1.29, yaw:first*.54+lower*.46, pitch:weight*.034}
      }
    },
    pavement,
    finishRoad: scenicFinishRoad(ride, track, circuit?.lap),
    trees,
    houses,
    update(s: number, dt = 0, elevation = 45, fair = true) {
      const p = trackAt(ride, s)
      wildlife?.(p.x, p.z, dt)
      birds.update(p.x, p.z, dt, fair && elevation > 8)
      updateTerrain?.(30 + rows * (s + RUNOUT) / track.total)
      contacts.update(p.x, p.z)
      village.update(p.x, p.z, dt, season, elevation)
      const at = RUNOUT + s
      const onFirstClimb = circuit && at >= hillEntry && at <= hillExit
      climbs?.update(onFirstClimb ? at + circuit.hillLap : at, dt)
      if (avenueGroup) avenueGroup.visible = at > avenue - 760
      tide += dt
      if (mirror) mirror.uniforms.tide.value = tide
      selectReflections?.(p.x, p.z)
      if (dt > 0) for (const [mesh, source] of moorings) {
        if (!mesh.visible || !mesh.parent?.visible) continue
        const a = mesh.instanceMatrix.array
        for (let i = 0; i < a.length; i += 16) {
          const phase = source[i + 12] * .38
          a[i + 12] = source[i + 12] + .42 * Math.sin(.32 * tide + phase)
          a[i + 13] = source[i + 13] + .085 * Math.sin(1.36 * tide + phase)
        }
        mesh.instanceMatrix.needsUpdate = true
      }
      if (dt > 0) for (const fan of fans) fan.update(tide)
      for (const { mesh, mid, reach } of verges(s, flowerRevision)) {
        mesh.visible = Math.abs(mid - s) < reach && (mesh.name !== 'blooms' || season !== 'winter')
      }
      for (const { mesh, mid } of crowds(s)) mesh.visible = Math.abs(mid - s) < 280
      for (const sector of circuit ? ranges : inView(at)) {
        let gap = Math.abs(sector.mid - RUNOUT - s)
        if (circuit) {
          // Whichever branch the rider takes, the other one is in view
          // across the junction. Keep both sides of the square in town.
          if (at > hillEntry - 530 && at < hillExit + 530)
            gap = Math.min(gap, Math.abs(sector.mid - at - circuit.hillLap))
          if (at > hillEntry + circuit.hillLap - 530 && at < hillExit + circuit.hillLap + 530)
            gap = Math.min(gap, Math.abs(sector.mid - at + circuit.hillLap))
        }
        showSector(sector.group, sector.near - gap)
        showSector(sector.far, farReach - gap)
      }
      // The hero landforms: drawn within 5 km of the rider (the fog has taken the rest)
      for (const c of skyChunks) c.group.visible = Math.abs(c.mid - RUNOUT - s) < 5000 + SKY_CHUNK_M / 2
    },
    repaint(next: Season) {
      range?.repaint(next)
      foothills?.repaint(next)
      divide?.repaint(next)
      season = next
      for (const mesh of fawns) mesh.visible = next === 'spring' || next === 'summer'
      flowerRevision++
      for (const mesh of blooms) mesh.visible = next !== 'winter'
      for (const paint of repaints) paint(coloursFor(next))
    },
    dispose() {
      moorings.clear()
      disposePlace?.()
      disposeFans?.()
      climbs?.dispose()
      masonry?.dispose()
      quay?.dispose()
      corridor?.dispose()
      district?.dispose()
      stone?.dispose()
      village.dispose()
      birds.dispose()
      paving?.dispose()
      contacts.dispose()
      hero.dispose()
      if (wood) wood.dispose()
      vergeStone.dispose()
      releaseDepth?.()
      terrainPaint?.dispose()
      branchPaint?.dispose()
      world.remove(root)
      root.traverse((o) => {
        if (o instanceof THREE.InstancedMesh) o.dispose()
        else if (o instanceof THREE.Mesh) o.geometry.dispose()
      })
      pennantCloth?.dispose()
      mirror?.dispose()
      distantFir?.dispose()
      for (const fan of fans) fan.geometry.dispose()
      for (const shape of Object.values(shapes)) shape.dispose()
      painted.dispose()
      leaves.dispose()
      solidLeaves.dispose()
      tussocks.dispose()
      metal.dispose()
      lit.dispose()
      land.dispose()
    },
  }
}

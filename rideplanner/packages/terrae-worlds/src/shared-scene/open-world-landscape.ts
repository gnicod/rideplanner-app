import { terrainTile } from './terrain-tile'
import { clipPlacements, indexStageModel } from './tour-visibility'
import { timberFinish } from './timber'
import { horizonTiles, type HorizonTile } from './horizon-tiles'
import { clipGrid } from './grid-visibility'
import { blossomDrift } from './blossom-drift'
import { fjordFerry } from './fjord-ferry'
import { roadsideFans, routeStops } from './roadside-fans'
import { ARCHITECTURE, detailedBuilding, hasJoinery } from './architecture'
import { REVERMONT_MODELS, VINE_MODELS, harvestVines } from './revermont-models'
import { paintHillsides } from './hillside-paint'
import { hillsideClusters } from './hillside-clusters'
import slopeModels from './slope-models.json'
import { makePigmentToon } from './pigment-shade'
import { branchTile } from './branch-tile'
import { canopyPair, paintCrown, weatherSpruce } from './canopy-light'
import { vergePlant } from './grove-model'
import { farTree, isTreeModel, treeModel } from './tree-models'
import { ICE_MODELS, thaw, weather } from './ice-models'
import { icefield, type Icefield } from './icefield'
import { highRoadScene } from './high-road-scene'
import { waterReflection } from './water-reflection'
import { SCAPE } from '@terrae/engine/simulation'
import { livingPlan } from '../shared/open-world/living-worlds'
import { livingScenes } from './living-scenes'
import { ROADSIDE_SILHOUETTES } from './roadside-silhouettes'
import { shadePassages } from './passage-light'
import { borderRailway, celebrate, celebrationSites } from './around-landmarks'
import { countrySites } from '@terrae/engine/scene-kit'
import { mountainTraffic } from './mountain-life'
import { bikeLamp, lanternFlight, lightWindows, litFrontage } from './open-world-night'
// An open world drawn round the ride: the whole map's ground in streamed tiles (fine near the rider, coarse far), every
// road of the network (the route rides one path through them), the sea, and the biome kit's dressing (woods, fields,
// villages, the hero landforms, a painted backdrop). The world's frame is the map's; the ride's is its route's start,
// so everything sits in a root shifted by the route's origin.
import { rangeAir } from '@terrae/engine/scene-kit'
import { mountainLight } from '@terrae/engine/scene-kit'
import * as THREE from 'three'
import { PlacementGroup } from './placement-group'
import { trackAt, type Track } from '@terrae/engine/simulation'
import type { Season } from '@terrae/engine/simulation'
import type { CompiledWorld, PlaceDef } from '../shared/open-world/world-map'
import { inTorrent, glacierStream, torrentCell, torrentGround } from './alpine-stream'
import { inBeck, beckCell, beckGround, daleMist, millBeck } from './yorkshire-beck'
import { FRONTIER_MODELS } from './frontier-models'
import { HIGHLAND_MODELS } from './highland-models'
import { SIGHT_MODELS } from './sight-models'
import { DISTRICT_MODELS } from './district-models'
import { districtLake, districtWaterAt } from '../shared/open-world/worlds/districts'
import { districtTraffic, lakeSurface, waterfront } from './district-water'
import { isLandmark, landmarkModel, LANDMARK_LOD, type Landmark } from './landmark-models'
import { planSights } from './sight-plan'
import { buildSight, clearApproaches, sightSprings } from './world-sights'
import { wallSections } from './great-wall'
import { WALL_RIDGES } from '../shared/open-world/worlds/highlands'
import { springSteam } from './geothermal'
import { frontierRock } from './frontier-ground'
import { sandstoneArch } from './sandstone-arch'
import { cascadeWater, climbSigns } from './sapins'
import { roadsides } from './open-world-countryside'
import { roadHeight, type RoadHeight } from '@terrae/engine/scene-kit'
import { networkGround, networkRoads, roadSections } from './open-world-roads'
import { newBuf, stripMesh } from '@terrae/engine/scene-kit'
import { kangaroos } from './red-centre'
import { moulinSails } from './valensole'
import { fishingBoat } from './catalan-coast'
import { deerSites, hasDeer } from './deer'
import type { Meadow, MeadowSite } from '@terrae/engine/scene-kit'
import { lavenderPaint } from '@terrae/engine/scene-kit'
import { soaringBirds } from './soaring-birds'
import { landscapeStyle } from './landscape-style'
import { regionalModel } from './regional-models'
import { roadsideGaps, worldVerge } from './world-verge'
import { VERGE_MODELS } from './verge-models'
import { groundContacts } from './ground-contacts'
import { villageLife } from './village-life'
import { expandRideModel, rideModel } from './world-model'
import { fitTreeSilhouette, treeTransition } from '@terrae/engine/scene-kit'
import { lodFade, seeded, snowy, tintWhiteOnly, windy } from '@terrae/engine/scene-kit'
import { withCloudShadow } from '@terrae/engine/scene-kit'
import { heroMaterial, roadsideStone } from './hero-material'
import { glacialRange } from './stage-range'
import { paintedBackdrop, ringNoise, type BackdropLayer } from './painted-backdrop'
import { OPEN_WORLD_KITS, type WorldKit } from './open-world-kits'
import { WATER_COLOUR_IDS } from '@terrae/engine/simulation'
import type { SharedMats } from '@terrae/engine/scene-kit'

const TILE = 800
const NEAR_STEP = 12.5
const FAR_STEP = 50
const NEAR_R = 860
const PROPS_R = 690
const SET_R = 3900

const LOCAL_MODELS = {
  ...ARCHITECTURE,
  ...REVERMONT_MODELS,
  ...VINE_MODELS,
  'rock-shelf': () => expandRideModel('rock-shelf', slopeModels['rock-shelf']),
  ...ROADSIDE_SILHOUETTES, ...VERGE_MODELS, ...FRONTIER_MODELS, ...HIGHLAND_MODELS, ...SIGHT_MODELS, ...DISTRICT_MODELS, ...ICE_MODELS }
type Shape = Parameters<typeof rideModel>[0] | 'box' | 'roof' | 'culvert' | 'sandstone-arch' | keyof typeof LOCAL_MODELS | Landmark
const HEROES = new Set<Shape>(['castello', 'stone-abbey', 'butte', 'basalt-column', 'teide', 'roque', 'izana', 'lava-beacon', 'lava-fan', 'lava-wall', 'sandstone-rim', 'red-dome', 'moulin', 'roman-bay', 'bastide', 'campanile', 'aiguilles', 'alpage-chapel', 'aiguilles-refuge', 'comtois', 'hayloft', 'sapins-cirque', 'comtois-fountain', 'jura-bluff', 'pontoon', 'cingles', 'falaise', 'towers', 'snowrange', 'etretat', 'rockcut', 'coast-parapet', 'seawall', 'crag',
  'polar-cabin', 'falu-house', 'ochre-house', 'croft', 'casa', 'casa-blue', 'casa-red', 'casa-tall', 'faro', 'monastery', 'tower', 'chalet', 'barn', 'cottage', 'escarpment', 'mesa', 'monolith', 'arch', 'dale-arch', 'beck-mill', 'dale-church', 'field-barn', 'fell-wall', 'dale-scar'])
const TREES = new Set<Shape>(['canopy', 'shade-tree', 'acacia', 'date-palm', 'fan-palm', 'snow-spruce', 'arolla', 'orchard-elm', 'jura-spruce', 'forest-fir', 'canary-pine', 'ghost-gum', 'wind-larch', 'silver-fir', 'parasol', 'holm-oak', 'olive', 'cypress', 'fir', 'broadleaf', 'gum', 'beech', 'ash', 'larch', 'oak', 'palm', 'pine'])
// Nothing green grows on ice or in fresh till.
const GROWS = new Set<Shape>([...TREES, 'birch', 'snow-ghost', 'forest-fir', 'shrub', 'hedge', 'heath', 'bracken', 'gorse', 'meadow', 'wildflowers', 'flower-drift',
  'flower-bush', 'wild-bank', 'dry-bank', 'thyme', 'garrigue', 'dwarf-pine', 'sheep', 'montbeliarde', 'roe', 'fawn'])
const DISTANT = new Map<Shape, Shape>([
  ...LANDMARK_LOD,
  ['acacia', 'acacia-far'], ['date-palm', 'date-palm-far'], ['cypress', 'cypress-far'], ['palm', 'palm-far'],
  ['olive', 'oak-far'], ['shade-tree', 'oak-far'], ['snow-spruce', 'snow-ghost'], ['fan-palm', 'palm'], ['canopy', 'oak-far'], ['watchtower', 'watchtower-far'],
  ['arolla', 'arolla-far'], ['orchard-elm', 'orchard-elm-far'], ['jura-spruce', 'jura-spruce-far'],
  ['canary-pine', 'canary-pine-far'], ['ghost-gum', 'ghost-gum-far'], ['spinifex', 'spinifex-far'],
  ['lavandin', 'lavandin-far'], ['wind-larch', 'fir-far'], ['garrigue', 'garrigue-far'], ['silver-fir', 'fir-far'], ['ash', 'ash-far'], ['fell-wall', 'fell-wall-far'], ['parasol', 'parasol-far'], ['fir', 'fir-far'], ['larch', 'fir-far'], ['pine', 'fir-far'],
  ['holm-oak', 'oak-far'], ['beech', 'oak-far'], ['oak', 'oak-far'], ['gum', 'oak-far'],
])
const REACH = new Map<Shape, number>([
  ['savagnin', 575], ['serac', 900], ['serac-block', 900], ['floe', 1500],
  ['culvert', 360], ['rock-shelf', 440], ['stone-bank', 169], ['wild-bank', 51], ['dry-bank', 55], ['split-rock', 162], ['snow-drift', 180], ['flower-bush', 110],
  ['snow-spruce', 455], ['shade-tree', 475], ['fan-palm', 460], ['wave-mosaic', 175],
  ['reindeer', 198], ['highland-cow', 245], ['camel', 230], ['birch', 390], ['snow-ghost', 455],
  ['sun-observatory', 590], ['penjor', 300], ['alpine-hut', 430],
  ['llama', 165], ['adobe', 440], ['meru', 540],
  ['sunflowers', 185], ['festival-lights', 430],
  ['bracken', 135], ['parapet', 350], ['agave', 247], ['flower-drift', 94], ['aa-lava', 216], ['retama', 146], ['lava-wall', 620], ['lava-fan', 360],
  ['spinifex', 188], ['saltbush', 245], ['ironstone', 206],
  ['sapins-falls', 815], ['sapins-cirque', 1180], ['comtois-fountain', 290], ['montbeliarde', 295], ['roe', 185], ['fawn', 185], ['gorse', 135], ['fell-wall-far', 505], ['fell-wall', 440], ['field-gate', 420], ['sheep', 235], ['heath', 145], ['meadow', 85], ['wildflowers', 95], ['scree', 120], ['walker', 180], ['tajinaste', 135],
  ['snow-pole', 260], ['dwarf-pine', 154], ['gneiss', 340], ['margallo', 138], ['vine-bay', 365], ['lavandin', 395], ['thyme', 106], ['garrigue', 175], ['rail', 260], ['stonewall', 270], ['stall', 200],
  ['bench', 125], ['bougainvillea', 150], ['pot', 110], ['umbrella', 230], ['lamp', 240], ['buoy', 200],
  ['rockcut', 590], ['coast-parapet', 510], ['seawall', 520],
])

export interface OpenWorldLandscape {
  callerAt?: ReturnType<typeof roadsideFans>['callerAt']
  roadsideCrowd?: ReturnType<typeof roadsideFans>['roadsideCrowd']
  readonly eclipse: number
  readonly shelter: number
  setPressure: (value: number) => void
  setStormGlow: (value: number) => void
  readonly sound: number
  groundY(x:number,z:number): number
  aimLamp: ReturnType<typeof bikeLamp>['aim']
  shaderSamples(): THREE.InstancedMesh[]
  pavement?: RoadHeight
  trees: number
  houses: number
  update(s: number, dt?: number, elevation?: number, fair?: boolean): void
  repaint(season: Season): void
  dispose(): void
}

export function openWorldLandscape(
  world: THREE.Group,
  ride: Track,
  w: CompiledWorld,
  origin: { x: number; z: number },
  season: Season,
  mats: Pick<SharedMats, 'ourBase' | 'ourOver' | 'water'>,
  onStream?: (group: THREE.Group) => void,
  meadow?: Meadow,
  week = 0,
  broadcast = false,
): OpenWorldLandscape {
  const vineyardRide = broadcast && w.def.id === 'jura'
  const sakura = broadcast && w.def.id === 'japan'
  const fjord = broadcast && w.def.id === 'norway'
  const kit: WorldKit = OPEN_WORLD_KITS[w.def.kit]
  const root = new THREE.Group()
  root.position.set(-origin.x, -ride.baseAlt, -origin.z)
  world.add(root)
  const alpine = w.def.id === 'alps'
  const outback = w.def.id === 'outback'
  const signs = climbSigns(w, root)
  const sights = planSights(w)
  const celebrations = celebrationSites(w, sights)
  const lake = districtLake(w.def)
  const cascade = w.def.id === 'jura' || sights.some(s => s.kind === 'falls' || s.kind === 'jungle' || s.feature === 'falls' || s.scene === 'falls' || s.scene === 'waterfall') ? cascadeWater() : null
  const village = villageLife(root)
  const toon = makePigmentToon()
  // Thin sailcloth transmits sky light from the back as well.
  const canvas = new THREE.MeshLambertMaterial({ vertexColors: true })
  canvas.onBeforeCompile = shader => {
    // Let sky light reach both sides of the thin cloth at low sun angles.
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #if NUM_HEMI_LIGHTS > 0
        reflectedLight.indirectDiffuse += diffuseColor.rgb * hemisphereLights[0].skyColor * 0.35;
      #endif`)
  }
  const lit = withCloudShadow(toon({}, true))
  const painted = withCloudShadow(tintWhiteOnly(toon({ vertexColors: true }, true)))
  const vineyard = w.def.id === 'jura' ? withCloudShadow(tintWhiteOnly(toon({ vertexColors: true, flatShading: false }))) : null
  const canopy = withCloudShadow(lodFade(windy(tintWhiteOnly(toon({ vertexColors: true, flatShading: true }, true)), .00042, 'stand')))
  canopy.userData.isFoliage = true
  const branches = branchTile()
  const sprays = canopyPair(toon, branches)
  const leafClusters = branchTile('broadleaf')
  const rounded = canopyPair(toon, leafClusters, true)
  const whorls = (k: Shape) => /fir|spruce|larch/.test(k)
  const lavender = withCloudShadow(lavenderPaint(toon({ vertexColors: true, flatShading: false, side: THREE.DoubleSide })))
  const tussocks = withCloudShadow(windy(tintWhiteOnly(toon({ vertexColors: true, flatShading: false })), .12, 'plant'))
  const flowers = withCloudShadow(windy(tintWhiteOnly(toon({ vertexColors: true }, true)), 0.12, 'plant'))
  const land = withCloudShadow(toon({ flatShading: false, vertexColors: true }))
  land.userData.paintLand = true
  const contacts = groundContacts(land)
  const freshSnow = { value: 0 }
  const caps = { mode: 'crown' as const, k: freshSnow }
  const snowyRegion = ['ardennes', 'jura', 'alps', 'dales', 'dolomites', 'pyrenees', 'japan', 'rockies', 'norway', 'iceland', 'asturias', 'china', 'peru', 'patagonia', 'newzealand', 'scotland', 'sweden', 'lapland', 'nepal'].includes(w.def.id)
  if (snowyRegion) {
    // Share the road's world-space snow line, including when changing
    // seasons mid-ride. Keep rock faces and vertical masonry exposed.
    rangeAir(mountainLight(land))
    snowy(land, 0.55, undefined, true)
    snowy(painted, 0.32, caps, true)
    snowy(canopy, 0.32, caps, true)
    for (const { leaves, solidLeaves } of [sprays, rounded]) {
      snowy(leaves, 0.32, caps, true)
      snowy(solidLeaves, 0.32, caps, true)
    }
  } else rangeAir(land)
  if (kit.backdrop?.some(layer => layer.relief === 'granite' || layer.relief === 'sandstone')) {
    frontierRock(land)
  }
  const brushwork = paintHillsides(land, w.def.id)
  const hero = heroMaterial(toon, false, brushwork)
  const iceCaps: ((season: Season) => void)[] = []
  if (alpine) hero.flatShading = false
  const wood = brushwork && timberFinish(withCloudShadow(tintWhiteOnly(toon({ vertexColors: true }, true))), brushwork)
  const vergeStone = heroMaterial(toon, false, brushwork, true)
  const frontage = w.def.id === 'china' ? heroMaterial(toon, true) : undefined
  if (snowyRegion) {
    snowy(hero, 0.56, caps, true)
    if (wood) snowy(wood, 0.32, caps, true)
    snowy(vergeStone, 0.32, caps, true)
    if (frontage) snowy(frontage, 0.56, caps, true)
  }
  const clusters = hillsideClusters(w, TILE)
  const style = landscapeStyle(w.def.id)
  const detail = new Map<Shape, NonNullable<ReturnType<typeof regionalModel>>>()
  const shapes = new Map<Shape, THREE.BufferGeometry>()
  const localShape = (k: Shape): k is keyof typeof LOCAL_MODELS => Object.hasOwn(LOCAL_MODELS, k)
  const shape = (k: Shape) => {
    let g = shapes.get(k)
    if (!g) {
      if (isLandmark(k)) g = k.startsWith('ice-vault') ? thaw(landmarkModel(k)) : k === 'granite-spire' ? weather(landmarkModel(k)) : landmarkModel(k)
      else if (vineyardRide && k === 'savagnin') g = harvestVines()
      else if (isTreeModel(k)) {
        g = treeModel(k)
        if (whorls(k)) weatherSpruce(g)
        if (k === 'shrub') paintCrown(g, false)
        else if (TREES.has(k) && DISTANT.has(k)) paintCrown(g)
      }
      else if (k === 'birch' || k === 'tropical' || k === 'hedge' || k === 'garrigue' || k === 'garrigue-far') g = vergePlant(k)
      else if (alpine && (k === 'aiguilles' || k === 'snowrange')) {
        const range = glacialRange(k, season)
        g = range.geometry
        iceCaps.push(range.repaint)
      }
      else if (localShape(k)) g = LOCAL_MODELS[k]()
      else if (k === 'sandstone-arch') g = sandstoneArch()
      else if (k === 'box') g = new THREE.BoxGeometry()
      else if (k === 'roof') g = new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4)
      else if (k !== 'culvert') g = rideModel(k)
      const study = style && regionalModel(k, style, g)
      if (study) {
        detail.set(k, study)
        g?.dispose()
        g = study.full
      }
      if (!g) throw Error('Missing open world model ' + k)
      lightWindows(k,g)
      // Static roadside models have many hard edges. Build both views
      // once per model, before splitting the placements into world tiles.
      if (roadsideStone(k) || k === 'rail') indexStageModel(g)
      shapes.set(k, g)
    }
    return g
  }
  const streetDetails = new Map<Shape, THREE.BufferGeometry>()
  const silhouettes = new Map<Shape, THREE.BufferGeometry>()
  function silhouette(k: Shape, far: Shape) {
    let g = silhouettes.get(k)
    if (!g) {
      // Each Blender species exports its own simplified crown. Use the
      // actual species even beyond the detail radius.
      const own = isTreeModel(k) ? farTree(k) : null
      g = fitTreeSilhouette(shape(k), own ?? shape(far))
      // Paint after fitting so both levels share the tree's scale.
      if (own) {
        paintCrown(g)
        own.dispose()
      }
      silhouettes.set(k, g)
    }
    return g
  }
  let trees = 0
  let houses = 0
  const { grid, vertex, coarseHeight } = networkGround(w, NEAR_STEP)
  const colour = new THREE.Color()

  // --- Ground ---------------------------------------------------------------------------------------------------
  const { x0, z0, x1, z1 } = w.def.bounds
  const PAD = 2400
  const tx0 = Math.floor((x0 - PAD) / TILE)
  const tx1 = Math.ceil((x1 + PAD) / TILE)
  const tz0 = Math.floor((z0 - PAD) / TILE)
  const tz1 = Math.ceil((z1 + PAD) / TILE)
  const shoreTint = new THREE.Color(w.def.id === 'iceland' ? '#302b3b' : w.def.id === 'utah' ? '#d48050' : '#c9b986')
  const groundColour = (x: number, z: number, y: number, slope: number, out: THREE.Color) => {
    kit.ground(x, z, y, slope, w, out)
    glaciers?.paint(x, z, out)
    if (!lake || z >= -4000) return
    if (districtWaterAt(w.def,x,z) === lake.level && y < lake.level+5) {
      out.lerp(shoreTint, THREE.MathUtils.smoothstep(lake.level+5-y,0,6))
    }
  }

  const encounterPlan = livingPlan(w, week)
  const glaciers = icefield(w, sights, encounterPlan)
  const streamCell = alpine ? torrentCell : beckCell
  const banks = alpine ? torrentGround(root, land, coarseHeight, groundColour) : w.def.id === 'dales' ? beckGround(root, land, coarseHeight, groundColour) : null
  const H = banks?.height ?? coarseHeight
  // Carve glacial saddles and smaller broken ridges once at mesh creation.
  const rangesOnSky = (kit.backdrop as BackdropLayer[] | undefined)?.map((layer, i) => {
    if (sakura && i === 0) return { ...layer, relief: 'volcano' as const }
    if (!layer.relief && !layer.snow) return layer
    return {
      ...layer,
      snow: fjord ? (i === 0 ? 2250 : 1390) : layer.snow,
      height(a: number) {
        const h = layer.height(a)
        const spine = Math.abs(ringNoise(a, 27, i + 7) - 0.5)
        const cleft = Math.max(0, 0.35 - ringNoise(a, 64, i + 17))
        return h + Math.max(0, h - 180) * (0.21 * spine - 0.32 * cleft)
      },
    }
  })
  const reflection = waterReflection(mats.water, rangesOnSky ?? [], (kit.backdropBase ?? 0) - (w.def.waterLevel ?? 0))
  const living = livingScenes(root, w, H, week, contacts, reflection.uniforms, glaciers?.bare, { needles: branches, broadleaf: leafClusters })
  const highRoad = highRoadScene(root,w,H,living.plan)

  const fineHeight = (x: number, z: number) => vertex(x / NEAR_STEP, z / NEAR_STEP)
  function startFine(t: Tile) {
    return terrainTile(t.ix * TILE, t.iz * TILE, TILE / NEAR_STEP, NEAR_STEP, fineHeight, groundColour, banks ? streamCell : undefined)
  }

  function nearTile(geo: THREE.BufferGeometry) {
    geo.computeBoundingSphere()
    const mesh = new THREE.Mesh(geo, land)
    // Flat tiles have very loose spheres. Draw opaque foreground first so
    // hidden terrain fragments can fail the depth test before lighting.
    mesh.renderOrder = .04
    geo.computeBoundingBox()
    const bounds = new THREE.Box3()
    mesh.intersectsFrustum = frustum => frustum.intersectsBox(bounds.copy(geo.boundingBox!).applyMatrix4(mesh.matrixWorld))
    const side = TILE / NEAR_STEP + 2
    clipGrid(mesh, side, side)
    mesh.matrixAutoUpdate = false
    mesh.receiveShadow = true
    return mesh
  }

  interface Tile {
    ix: number
    iz: number
    cx: number
    cz: number
    step: number
    far: HorizonTile | null
    near: THREE.Mesh | null
    draft?: ReturnType<typeof terrainTile>
    ready?: THREE.Mesh
    props: THREE.Group | null
    trees: number
    houses: number
  }
  const tiles: Tile[] = []
  const ground = new THREE.Group()
  root.add(ground)
  for (let iz = tz0; iz < tz1; iz++)
    for (let ix = tx0; ix < tx1; ix++) {
      const outside = ix * TILE + TILE < x0 - 200 || ix * TILE > x1 + 200 || iz * TILE + TILE < z0 - 200 || iz * TILE > z1 + 200
      const step = outside ? FAR_STEP * 2 : FAR_STEP
      tiles.push({ ix, iz, step, cx: ix * TILE + TILE / 2, cz: iz * TILE + TILE / 2, far: null, near: null, props: null, trees: 0, houses: 0 })
    }

  // --- Sea ------------------------------------------------------------------------------------------------------
  /** The water's attributes from the ground under it: its depth, and how far it is from the shore (about) */
  const waterLevel = w.def.waterLevel ?? 0
  function seaAttrs(geo: THREE.BufferGeometry) {
    const pos = geo.getAttribute('position')
    const n = pos.count
    const depth = new Float32Array(n)
    const shore = new Float32Array(n)
    const bed = kit.lakeBounds ? w.heightAt : w.def.terrain
    for (let i = 0; i < n; i++) {
      const d = Math.max(0.3, waterLevel - bed(pos.getX(i), pos.getZ(i)))
      depth[i] = kit.lakeBounds ? d * (kit.waterClass === 'med-turquoise' || kit.waterClass === 'karst-blue' ? .136 : .29) : d
      // Past the sand band at the very edge: a harbour is turquoise right up to its quay
      shore[i] = Math.min(400, Math.max(kit.lakeBounds ? 0 : 9, depth[i] * 6))
    }
    geo.setAttribute('wDepth', new THREE.BufferAttribute(depth, 1))
    geo.setAttribute('wShore', new THREE.BufferAttribute(shore, 1))
    geo.setAttribute('wSea', new THREE.BufferAttribute(new Float32Array(n).fill(waterLevel === 0 && w.def.id !== 'norway' ? 1 : 0), 1))
    geo.setAttribute('wClass', new THREE.BufferAttribute(new Float32Array(n).fill(kit.waterClass ? WATER_COLOUR_IDS.indexOf(kit.waterClass) : 0), 1))
    geo.setAttribute('wFlow', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
  }
  if (kit.sea) {
    const bounds = kit.lakeBounds ?? w.def.bounds
    const W = bounds.x1 - bounds.x0 + (waterLevel ? 0 : 40000)
    const D = bounds.z1 - bounds.z0 + (waterLevel ? 0 : 30000)
    // Use the fine mesh for shoreline detail. The deep sea has no
    // short depth transitions and can share larger triangles.
    const ocean = new THREE.PlaneGeometry(W, D, 136, 88).rotateX(-Math.PI / 2)
    ocean.translate((bounds.x0 + bounds.x1) / 2, waterLevel, (bounds.z0 + bounds.z1) / 2)
    seaAttrs(ocean)
    // Draw the inlets before the distant sea, both after the opaque
    // terrain and before the late sky. Early depth can reject the bed
    // below islands and the expensive second layer beneath each cove.
    const seaMesh = new THREE.Mesh(ocean, mats.water)
    seaMesh.renderOrder = .16
    clipGrid(seaMesh, 136, 88, 2)
    root.add(seaMesh)
    // Fine water over the harbours and coves the kit names: the depth (turquoise shallows) needs a close grid
    for (const b of kit.fineWater ?? []) {
      const nx = Math.round((b.x1 - b.x0) / 10)
      const nz = Math.round((b.z1 - b.z0) / 10)
      const patch = new THREE.PlaneGeometry(b.x1 - b.x0, b.z1 - b.z0, nx, nz).rotateX(-Math.PI / 2)
      patch.translate((b.x0 + b.x1) / 2, waterLevel + 0.04, (b.z0 + b.z1) / 2)
      seaAttrs(patch)
      const inlet = new THREE.Mesh(patch, mats.water)
      inlet.renderOrder = .12
      clipGrid(inlet, nx, nz, 2)
      root.add(inlet)
    }
  }

  // --- Roads ----------------------------------------------------------------------------------------------------
  const base = newBuf()
  const paint = newBuf()
  const tarmac = new THREE.Color(kit.tarmac)
  const ranges = networkRoads(w, base, paint, tarmac)
  const lighting = shadePassages(living.plan, ranges, base, paint)
  const lamp = bikeLamp(mats.ourBase, origin, contacts.roadLight, lighting?.effect)
  const asphalt = stripMesh(base, lamp.material)
  if (lighting) asphalt?.geometry.setAttribute('aPassage', lighting.attribute)
  const markings = stripMesh(paint, mats.ourOver)
  const sections: THREE.Mesh[] = []
  for (const surface of [asphalt, markings]) {
    if (!surface) continue
    // Even the original regions can have more than a hundred thousand
    // triangles behind the rider. Keep the complete surface for tyre contact.
    // Thin paint falls below a pixel well before the carriageway disappears.
    // Small batches keep a distant switchback out of the paint pass.
    sections.push(...roadSections(surface, surface === markings ? 540 : 1000))
  }
  for (const section of sections) {
    section.matrixAutoUpdate = false
    root.add(section)
  }

  // --- Props ----------------------------------------------------------------------------------------------------
  const obj = new THREE.Object3D()
  const batch = new Map<Shape, { m: THREE.Matrix4; c: string }[]>()
  let rand = seeded(1)
  const snowHeight = w.def.id === 'norway' ? 1170 : w.def.id === 'rockies' ? 2240 : w.def.id === 'iceland' ? 898 : Infinity
  const hollows = living.plan.filter(p => p.monument && ['wall','lake','ferry','cenote'].includes(p.monument))
  function prop(k: Shape, x: number, y: number, z: number, sx: number, sy: number, sz: number, ink: string, yaw = 0, lean = 0) {
    if (highRoad?.reserved(x,z)) return
    if (glaciers && GROWS.has(k) && glaciers.bare(x, z) > .3) return
    // The lenga woods stop below the permanent snow of the icefield.
    if (w.def.id === 'patagonia' && y > waterLevel + 690 && GROWS.has(k)) return
    // Even props from adjacent tiles must respect the sculpted bank.
    for (const p of hollows) {
      const u = x - p.x, v = z - p.z
      if (Math.abs(u) > 176 || Math.abs(v) > 176) continue
      const length = p.monument === 'cenote' ? 106 : 140
      const width = p.monument === 'wall' || p.monument === 'cenote' ? 44 : 116
      if (((u*p.dx + v*p.dz)/length)**2 + ((u*p.dz - v*p.dx)/width)**2 < 1) return
    }
    if (lake && z < -6000 && y > snowHeight && (k === 'flower-drift' || k === 'wildflowers' || k === 'meadow')) return
    if (lake && (TREES.has(k) || k === 'canopy' || k === 'oak-far') && districtWaterAt(w.def,x,z) === lake.level && y < lake.level+.4) return
    if (k === 'flower-drift') {
      // The short mixed flower banks already cover the edge. Keep only
      // the taller clumps beyond it, avoiding a double row at every sight.
      if (w.roadNear(x,z).d < 7.15) return
    }
    if (k === 'snow-ghost') k = 'snow-spruce'
    if (k === 'bougainvillea') k = 'flower-bush'
    if (k === 'palm' && (w.def.id === 'rio' || w.def.id === 'bali')) k = 'fan-palm'
    // Select a species per stand, independent of tile order and camera distance.
    const stand = Math.sin(Math.floor(x / 94) * 7.3 + Math.floor(z / 121) * 4.7)
    if (stand > .58) {
      if (k === 'fir' && alpine && y > 1140) k = 'arolla'
      else if (k === 'fir' && w.def.id === 'jura') k = 'jura-spruce'
      else if (k === 'oak' && (w.def.id === 'dales' || w.def.id === 'atlantic')) k = 'orchard-elm'
    }
    obj.position.set(x, y, z)
    obj.rotation.set(0, yaw, lean)
    obj.scale.set(sx, sy, sz)
    obj.updateMatrix()
    let list = batch.get(k)
    if (!list) batch.set(k, (list = []))
    list.push({ m: obj.matrix.clone(), c: ink })
  }
  // Keep the full branch structure near the camera. Divide long stretches
  // into small batches so trees behind a bend can be culled together.
  const batches = new Map<THREE.InstancedMesh, { k: Shape; reach: number; far?: Shape; transition?: (d: number) => void }>()
  const seasonal = new Map<THREE.InstancedMesh, Float32Array>()
  const sails = new Map<THREE.InstancedMesh, Float32Array>()
  function recolour(mesh: THREE.InstancedMesh, original: Float32Array) {
    const ink = mesh.name === 'lavandin' || mesh.name === 'thyme'
      ? season === 'spring' ? '#778462' : season === 'autumn' ? '#877f62' : season === 'winter' ? '#797c6c' : null
      : mesh.name === 'vine-bay' || mesh.name === 'savagnin'
      ? season === 'autumn' ? '#a46536' : season === 'spring' ? '#7a9945' : season === 'winter' ? '#766449' : null
      : season === 'autumn' ? '#da8c45' : season === 'winter' ? '#84918b' : null
    if (!mesh.instanceColor) return
    mesh.instanceColor.array.set(original)
    if (ink) for (let i = 0; i < mesh.count; i++) mesh.setColorAt(i, colour.set(ink).multiplyScalar(0.7 + i % 4 * 0.12))
    mesh.instanceColor.needsUpdate = true
  }
  function flush(parent: THREE.Group, cast: boolean) {
    for (const [k, instances] of batch) {
      const blocks = new Map<number, typeof instances>()
      // Split dense stands and long walls before culling and shadow tests.
      // Otherwise one tree near the camera promotes a whole hillside.
      const wall = k === 'fell-wall' || k === 'stone-bank'
      const street = frontage && litFrontage(k)
      // Keep just the nearby stand in full detail, especially where a
      // tall conifer's bounding sphere straddles the shadow box.
      const evergreen = k === 'silver-fir' || k === 'snow-spruce' || k === 'pine' || k === 'wind-larch'
      const dense = evergreen || street || wall || k === 'cypress' || k === 'date-palm' || k === 'acacia' || k === 'palm'
      const size = k === 'rock-shelf' ? 320 : street ? 64 : wall ? 54 : k === 'savagnin' ? 80 : evergreen ? 88 : dense ? 156 : Object.hasOwn(VERGE_MODELS, k) ? 83 :
        k === 'canopy' ? 172 : REACH.has(k) ? 160 : DISTANT.has(k) ? 295 : 520
      const single = instances.length < 35 && !REACH.has(k) && !dense
      for (const v of instances) {
        const a = v.m.elements
        const key = single ? 0 : Math.floor(a[12] / size) * 65536 + Math.floor(a[14] / size)
        const block = blocks.get(key)
        if (block) block.push(v)
        else blocks.set(key, [v])
      }
      for (const list of blocks.values()) addBatch(parent, cast, k, list)
    }
    batch.clear()
  }
  function addBatch(parent: THREE.Group, cast: boolean, k: Shape, list: { m: THREE.Matrix4; c: string }[]) {
    const geo = shape(k)
    const levels = detail.get(k)
    const material = k === 'sapins-falls' && cascade ? cascade.material : k === 'sailboat' ? canvas : k === 'meadow' || k === 'wildflowers' || k === 'flower-drift' || k === 'retama' || k === 'tajinaste' ? flowers
      : k === 'spinifex' ? tussocks
      : k === 'savagnin' && vineyard ? vineyard
      : k === 'lavandin' ? lavender
      : wood && geo.hasAttribute('aTimber') ? wood
      : roadsideStone(k) ? vergeStone
      : HEROES.has(k) || k === 'hacienda' || k === 'watchtower' || isLandmark(k) || Object.hasOwn(SIGHT_MODELS, k) || Object.hasOwn(DISTRICT_MODELS, k) || Object.hasOwn(REVERMONT_MODELS, k) ? hero : geo.hasAttribute('color') ? painted : lit
    const street = frontage && litFrontage(k) ? frontage : undefined
    const finish = k === 'birch' || k === 'tropical' ? rounded.solidLeaves
      : k === 'hedge' || k === 'shrub' || k === 'flower-bush' || k === 'garrigue' || k === 'garrigue-far'
        ? sprays.solidLeaves : street ?? material
    const mesh = new THREE.InstancedMesh(geo, geo.hasAttribute('aPart') ? village.material(k, finish) : finish, list.length)
    // Let the opaque houses occlude terrain and trees before their expensive
    // lighting passes. The sky and transparent effects keep their normal order.
    if (street) mesh.renderOrder = -.08
    // Draw distant peaks after the opaque near and far tiles (.04, .05).
    if (k === 'aiguilles' || k === 'snowrange' || k === 'towers') mesh.renderOrder = .08
    mesh.name = k
    mesh.userData.caster = k === 'bastide' || k === 'campanile' || k === 'moulin' || k === 'roman-bay' ||
      (cast && k !== 'rock-shelf' && k !== 'wild-bank' && k !== 'dry-bank' && k !== 'wave-mosaic' && k !== 'snow-drift' && k !== 'forest-fir' && k !== 'flower-drift' && !HEROES.has(k) && k !== 'fell-wall-far' && k !== 'lavandin' && k !== 'thyme' && k !== 'spinifex' && k !== 'saltbush' && k !== 'ironstone' && k !== 'aa-lava' && k !== 'retama') ||
      k === 'aiguilles-refuge' || k === 'alpage-chapel' || k === 'comtois' || k === 'hayloft' || k === 'fell-wall' || k === 'beck-mill' || k === 'dale-arch' || k === 'dale-church' || k === 'field-barn' || k === 'cottage'
    list.forEach((v, i) => {
      mesh.setMatrixAt(i, v.m)
      mesh.setColorAt(i, colour.set(v.c).multiplyScalar(0.86 + ((i * 7919) % 97) / 97 * 0.24))
    })
    contacts.register(mesh, TREES.has(k) || k === 'birch' || k === 'snow-ghost')
    if (TREES.has(k)) trees += list.length
    if (k.startsWith('casa') || ['polar-cabin', 'falu-house', 'ochre-house', 'croft', 'station-house', 'bastide', 'campanile', 'aiguilles-refuge', 'alpage-chapel', 'comtois', 'hayloft', 'house', 'field-barn', 'dale-church', 'barn', 'horreo', 'cottage', 'chalet', 'tile-house', 'turf-home'].includes(k)) houses += list.length
    mesh.computeBoundingSphere()
    // A long thin row of trees can be hundreds of metres away and still
    // enclose the rider in its bounding sphere. Keep a second, tighter lower
    // bound on the distance before requesting the full branch geometry.
    const far = k === 'canopy' && w.def.id === 'china' ? 'canopy-far' : DISTANT.get(k)
    if ((far || levels || hasJoinery(k) || k === 'savagnin') && mesh.count > 5) mesh.computeBoundingBox()
    // A diagonal row can miss the whole camera or shadow frustum even
    // when the batch sphere encloses it. Only use fixed instance transforms
    // and the original geometry here. Other LODs retain Three's sphere test.
    if ((TREES.has(k) || k === 'stone-bank' || k === 'fell-wall') && list.length > 1) {
      if (!geo.boundingBox) geo.computeBoundingBox()
      const boxes = list.map(v => geo.boundingBox!.clone().applyMatrix4(v.m).expandByScalar(1))
      clipPlacements(mesh, boxes)
    }
    const reach = REACH.get(k) ?? Infinity
    if (k === 'savagnin') {
      batches.set(mesh, { k, reach, transition: d => {
        if (season === 'winter') {
          mesh.visible = d < 145
          mesh.geometry = shape('savagnin-bare')
        } else mesh.geometry = shape(d > 48 ? 'savagnin-far' : season === 'spring' ? 'savagnin-leaf' : k)
      } })
    } else if (far && TREES.has(k)) {
      mesh.material = isTreeModel(k) ? (whorls(k) ? sprays : rounded).leaves : canopy
      batches.set(mesh, { k, reach, transition: treeTransition(mesh, silhouette(k, far), 100, 150) })
    } else if (levels) {
      batches.set(mesh, { k, reach, transition: d => { mesh.geometry = levels.at(d) } })
    } else if (hasJoinery(k)) {
      if (!streetDetails.has(k)) streetDetails.set(k, detailedBuilding(k, geo))
      const detailed = streetDetails.get(k)!
      // Turrets and crow-step gables remain visible across the loch.
      const distance = k === 'loch-keep' ? 850 : k.includes('chapel') || k === 'campanile' || k === 'dale-church' ? 310 : 145
      batches.set(mesh, { k, reach, transition: d => { mesh.geometry = d < distance ? detailed : geo } })
    } else if (far || Number.isFinite(reach)) batches.set(mesh, { k, far, reach })
    if (k === 'felucca' || (k === 'sailboat' && ['jura', 'norway', 'rockies', 'sweden', 'scotland', 'cape', 'rio', 'greece'].includes(w.def.id)) || (w.def.id === 'catalunya' && (k === 'llaut' || k === 'yacht' || k === 'buoy'))) sails.set(mesh, Float32Array.from(mesh.instanceMatrix.array))
    if ((k === 'orchard-elm' || k === 'oak' || k === 'ash' || k === 'beech' || k === 'wind-larch' || k === 'larch' || k === 'vine-bay' || k === 'savagnin' || k === 'lavandin' || k === 'thyme') && mesh.instanceColor) {
      const original = Float32Array.from(mesh.instanceColor.array)
      seasonal.set(mesh, original)
      recolour(mesh, original)
    }
    // The geometry and instance attributes are shared by static tile batches.
    // Boats need their own moving transforms and independent reflections.
    if (!sails.has(mesh) && (TREES.has(k) || material === painted || material === lit || material === vergeStone || material === wood)) {
      mesh.userData.sharedScenery = true
      // Only fixed placements here. Animated parts and moving vehicles
      // need their own swept bounds. Tree twins carry the same transforms.
      if (TREES.has(k) || roadsideStone(k) || k === 'wild-bank' || k === 'dry-bank' ||
          k === 'heath' || k === 'hedge' || k === 'rail' || k === 'shrub')
        mesh.userData.cameraInstances = true
    }
    village.register(k, mesh)
    parent.add(mesh)
  }
  // A range can span kilometres. Sample the footprint in world space so
  // even a massif centred on a ridge reaches the ground on the valley side.
  function foundation(k: Shape, x: number, z: number, scale: number, yaw: number) {
    const geo = shape(k)
    if (!geo.boundingBox) geo.computeBoundingBox()
    const { min, max } = geo.boundingBox!
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    let low = H(x, z)
    for (let i = 0; i <= 16; i++) {
      const dx = (min.x + i / 16 * (max.x - min.x)) * scale
      for (let j = 0; j <= 8; j++) {
        const dz = (min.z + j / 8 * (max.z - min.z)) * scale
        low = Math.min(low, H(x + dx * c + dz * s, z + dz * c - dx * s))
      }
    }
    return low
  }
  const api = {
    foundation,
    prop,
    rand: () => rand(),
    H,
    w,
    glaciers,
  }

  function dressTile(t: Tile): THREE.Group {
    rand = seeded(t.ix * 7349 + t.iz * 1931 + 17)
    const x0 = t.ix * TILE
    const z0 = t.iz * TILE
    const nearby = sights.filter(p => Math.abs(p.x - t.cx) < TILE / 2 + 170 && Math.abs(p.z - t.cz) < TILE / 2 + 170)
    const encounters = living.plan.filter(p => Math.abs(p.x-t.cx)<TILE/2+182 && Math.abs(p.z-t.cz)<TILE/2+182)
    const beside = (x:number,z:number) => encounters.some(p => {
      const limit = p.monument ? 133 : p.detail ? 9 : p.kind === 'horses' ? 111 : p.passage ? 66 : 26
      if (Math.abs(p.x-x)>limit+17 || Math.abs(p.z-z)>limit+17) return false
      return Math.abs((x-p.x)*p.dx+(z-p.z)*p.dz)<limit && Math.abs((z-p.z)*p.dx-(x-p.x)*p.dz)<(p.monument ? (p.monument==='lake'||p.monument==='ferry'?112:32) : p.passage ? 16 : 12)
    })
    // Keep approaches open even when the building sits across a tile boundary.
    const landmarks = w.def.places.filter(p => p.climbLandmark &&
      Math.abs(p.x - t.cx) < TILE / 2 + 52 && Math.abs(p.z - t.cz) < TILE / 2 + 52)
    const nearLandmark = (x: number, z: number, radius = 38) =>
      landmarks.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < radius ** 2)
    const scatter: OpenWorldApi['prop'] = (k,x,y,z,...args) => {
      if (landmarks.length && nearLandmark(x, z, TREES.has(k) || k === 'poplar' ? 38 : 10)) return
      if ((TREES.has(k)||k==='snow-drift'||k==='walker'||k==='stall'||k==='shrub'||k==='hedge'||k==='bench') && beside(x,z)) return
      prop(k,x,y,z,...args)
    }
    const scenery = { ...api, prop: nearby.length ? clearApproaches(nearby, scatter) : scatter }
    kit.scatter(x0, z0, TILE, nearby.length ? { ...api, prop: clearApproaches(nearby, scatter, true) } : scenery)
    const sites: MeadowSite[] = []
    // Reserve the sign and its sightline, including props from a neighbouring
    // tile. The same seeded roadside scatter still runs in the same order.
    const boards = signs.landmarks.filter(b => Math.abs(b.x - t.cx) < TILE / 2 + 50 && Math.abs(b.z - t.cz) < TILE / 2 + 50)
    const nearBoard = (x: number, z: number) => boards.some(b => (b.x - x) ** 2 + (b.z - z) ** 2 < 38 ** 2)
    const verge: OpenWorldApi['prop'] = (k, x, y, z, ...args) => {
      if (nearBoard(x, z)) return
      scenery.prop(k, x, y, z, ...args)
    }
    roadsides(x0, z0, TILE, boards.length ? { ...scenery, prop: verge } : scenery, meadow ? sites : undefined)
    for (const p of nearby) {
      if (p.x >= x0 && p.x < x0 + TILE && p.z >= z0 && p.z < z0 + TILE) buildSight(p, api)
    }
    const occupied = (x: number, z: number) => {
      if (nearBoard(x, z) || beside(x,z)) return true
      for (const [k, list] of batch) {
        const pad = HEROES.has(k) ? 10 : k === 'meadow' || k === 'wildflowers' ? 0 : TREES.has(k) ? 2 : 2.6
        if (pad && list.some(({ m }) => Math.abs(m.elements[12] - x) < pad && Math.abs(m.elements[14] - z) < pad)) return true
      }
      return false
    }
    for (const p of celebrations) {
      if (p.x>=x0 && p.x<x0+TILE && p.z>=z0 && p.z<z0+TILE) celebrate(p, api, occupied)
    }
    for (const site of deerSites(w, t.ix * TILE, t.iz * TILE, TILE, H, occupied)) {
      const k = site.young ? .72 : 1
      prop(site.young ? 'fawn' : 'roe', site.x, site.y, site.z, k, k, k, '#ffffff', site.yaw)
    }
    const g = new PlacementGroup()
    // These centres already passed the kit's land and pavement tests.
    // Store anchors in ride coordinates, like the live routes.
    if (meadow && !['utah', 'cappadocia'].includes(w.def.id)) {
      for (const k of outback || w.def.id === 'canaries' ? [] : ['meadow', 'wildflowers', 'thyme'] as const) {
        for (const { m, c } of batch.get(k) ?? []) {
          const x = m.elements[12], y = m.elements[13], z = m.elements[14]
          if (y > 2440 || y < waterLevel + .35) continue
          const petals = k !== 'meadow' ? c : Math.sin(.16 * x + .21 * z) > .3 ? '#ffebbd' : ''
          sites.push({ x, y, z, petals })
        }
      }
      const farmland = ['jura', 'dales', 'provence', 'tuscany', 'atlantic'].includes(w.def.id)
      if (farmland || alpine || outback || ['canaries', 'catalunya', 'dolomites', 'pyrenees', 'peru', 'japan', 'bali', 'rockies', 'norway'].includes(w.def.id)) {
        const owns = (x: number, z: number) => x >= x0 && z >= z0 && x < x0 + TILE && z < z0 + TILE
        const town = (x: number, z: number) => w.def.stops.some(h => !h.viewpoint && (h.x - x) ** 2 + (h.z - z) ** 2 < 85 ** 2)
        const ground = (x: number, z: number) => {
          if (!owns(x, z) || w.roadNear(x, z).d < 6.35 || (alpine && inTorrent(x, z)) || (w.def.id === 'dales' && inBeck(x, z))) return null
          const y = H(x, z)
          if (y < districtWaterAt(w.def, x, z) + .72 || Math.abs(H(x + 1.4, z) - H(x - 1.4, z)) > .24 ||
            Math.abs(H(x, z + 1.4) - H(x, z - 1.4)) > .24 || occupied(x, z)) return null
          return y
        }
        for (const road of w.roads.values()) countrySites(sites, road.track, 0, road.track.total, owns, town, ground, farmland, w.def.id)
      }
      for (const p of sites) {
        p.x -= origin.x
        p.y -= ride.baseAlt
        p.z -= origin.z
      }
      meadow.set(g, sites)
    }
    const reserved = (x: number, z: number) => nearBoard(x,z) || nearLandmark(x,z) ||
      nearby.some(s => (s.x-x)**2 + (s.z-z)**2 < 100**2)
    const borders = [...batch].filter(([k]) => HEROES.has(k) || k === 'rail' || k === 'field-gate' || k === 'stonewall')
      .flatMap(([,list]) => list.map(v => v.m.elements))
    worldVerge(x0, z0, TILE, api, reserved, (x,z) => reserved(x,z) || beside(x,z) ||
      borders.some(a => Math.abs(a[12]-x) < 6 && Math.abs(a[14]-z) < 6))
    clusters?.(x0, z0, api, (x, z) => nearBoard(x,z) || beside(x,z) ||
      nearby.some(s => (s.x-x)**2 + (s.z-z)**2 < 38**2) ||
      w.def.places.some(p => (p.x-x)**2 + (p.z-z)**2 < 28**2))
    // Keep an inexpensive occupancy map for this tile only. Ignore small
    // grasses and paint when deciding if the middle distance is empty.
    const filled = new Set<number>()
    const cell = (x: number, z: number) => Math.floor(x / 32) * 65536 + Math.floor(z / 32)
    for (const [k, list] of batch) {
      if (!(TREES.has(k) || HEROES.has(k) || k === 'canopy' || k === 'rock-shelf' ||
            k === 'house' || k === 'barn' || k === 'chalet' || k === 'cottage' || k === 'broadleaf')) continue
      for (const { m } of list) filled.add(cell(m.elements[12], m.elements[14]))
    }
    roadsideGaps(x0, z0, TILE, api, (x, z) => reserved(x, z) || beside(x, z), (x, z) => {
      const centre = cell(x, z)
      return filled.has(centre) || filled.has(centre + 1) || filled.has(centre - 1) ||
        filled.has(centre + 65536) || filled.has(centre - 65536)
    })
    const oldTrees = trees
    const oldHouses = houses
    flush(g, true)
    t.trees = trees - oldTrees
    t.houses = houses - oldHouses
    return g
  }

  // Keep a tile of slack behind the rider for U-turns. Only the terrain
  // geometry and instance buffers belong to this tile. The Blender meshes,
  // materials and coarse ground are shared or needed on the horizon.
  function retire(t: Tile) {
    if (t.props) {
      meadow?.set(t.props)
      root.remove(t.props)
      for (const mesh of t.props.children) {
        if (!(mesh instanceof THREE.InstancedMesh)) continue
        batches.delete(mesh)
        seasonal.delete(mesh)
        sails.delete(mesh)
        contacts.retire(mesh)
        village.retire(mesh)
        mesh.dispose()
      }
      trees -= t.trees
      houses -= t.houses
      t.props = null
    }
    if (t.near || t.draft || t.ready) {
      if (t.near) {
        ground.remove(t.near)
        t.near.geometry.dispose()
        t.near = null
      }
      t.ready?.geometry.dispose()
      t.ready = undefined
      t.draft = undefined
      const n = TILE / NEAR_STEP
      for (let i = -1; i <= n + 1; i++) {
        const row = (t.ix * n + i) * 65536 + t.iz * n
        for (let j = -1; j <= n + 1; j++) grid.delete(row + j)
      }
    }
  }

  // The set pieces: villages, landmarks and hero landforms, kept in view far out
  const sets: { g: THREE.Group; x: number; z: number }[] = []
  const walls: { mesh: THREE.Mesh; near: THREE.BufferGeometry; far: THREE.BufferGeometry }[] = []
  if (w.def.id === 'china') {
    for (const ridge of WALL_RIDGES) {
      for (const { near, far } of wallSections(ridge, api)) {
        const mesh = new THREE.Mesh(near, hero)
        mesh.name = 'Great Wall'
        walls.push({ mesh, near, far })
        root.add(mesh)
      }
    }
    flush(root, false)
  }
  rand = seeded(4242)
  for (const p of w.def.places) {
    kit.place(p as PlaceDef, api)
    const g = new PlacementGroup()
    flush(g, false)
    root.add(g)
    sets.push({ g, x: p.x, z: p.z })
  }

  if (lake) {
    const harbour = new THREE.Group()
    harbour.add(new THREE.Mesh(lakeSurface(lake, api, living.plan.find(p => p.monument === 'ferry')), mats.water))
    waterfront(lake, api)
    flush(harbour, false)
    root.add(harbour)
    sets.push({ g: harbour, x: lake.x, z: lake.z })
  }
  const traffic = districtTraffic(root, api, sights, shape, painted)
  const borderTrain = borderRailway(root,api,shape,painted)
  if (borderTrain) flush(root,false)
  const moving = mountainTraffic(root, api, sights, shape, painted)
  const festival = w.def.id === 'china' ? lanternFlight(root,sights,H) : undefined

  // --- Painted backdrop -------------------------------------------------------------------------------------------
  const backdrop = rangesOnSky ? paintedBackdrop(rangesOnSky, -ride.baseAlt + (kit.backdropBase ?? 0)) : null
  if (backdrop) world.add(backdrop)

  const birds = soaringBirds(root, H, kit.sea || lake ? waterLevel : null)
  const roos = outback ? kangaroos(root, w, H, painted) : null
  const turnMill = w.def.id === 'provence' ? moulinSails(root, H, painted) : null
  const ferry = fjord ? fjordFerry(root, painted, w.def.waterLevel ?? 0, ride.baseAlt) : null
  const trawler = w.def.id === 'catalunya' ? fishingBoat(root, painted) : null
  const train = new THREE.Group()
  const beck = alpine ? glacierStream(root, w.roads.get('valley')!.track, hero) : banks ? millBeck(root, w.roads.get('valley')!.track, hero, prop) : null
  if (beck) flush(root, false)
  const mist = banks && !alpine ? daleMist(root, H)
    : w.def.id === 'asturias' ? daleMist(root, H, [
      [-2940, 1620], [-2260, 1840], [-1860, 1720], [-2900, 1250], [-1600, 580], [2100, 1510], [370, -990],
    ], 48, .23)
    : w.def.id === 'china' ? daleMist(root, H, [
      [-4390,-6190], [-3870,-6860], [-4100,-9560], [-110,-12100], [5360,-13530],
      [-2860, 1600], [-2710, 1210], [-2560, 950], [-2440, 1630], [-1710, 1350], [2400, -160], [3300, 900],
    ], 48, .16) : w.def.id === 'peru' ? daleMist(root,H,[
      [4140,-3020],[5490,-4070],[5720,-4530],[6070,-5550],[-3140,-2410],[740,-4100],
    ],65,.31) : w.def.id === 'scotland' ? daleMist(root,H,[[-4220,2010],[-2500,2210],[1400,-3320],[-2300,-5420]],54,.18)
      : ['bali','newzealand','patagonia','vietnam','nepal','rio','cape'].includes(w.def.id) ? daleMist(root,H,[
      [-7850,1860],[-6950,1820],[-5600,1600],[-3140,-2410],[740,-4100],[3380,-6210],[-4040,-7670],
    ],44,.2) : null
  const steam = w.def.id === 'iceland' || w.def.id === 'firehole'
    ? springSteam(root, H, sights.flatMap(s => sightSprings(s, { w, H })), w.def.id === 'iceland') : null
  const crossing = w.def.places.find(p => p.kind === 'viaduct')
  if (crossing) {
    prop('dale-train', crossing.x, w.roadNear(crossing.x, crossing.z).y + 33, crossing.z, 1, 1, 1, '#ffffff', -Math.PI / 2)
    flush(train, false)
    root.add(train)
  }
  const balloons = ['provence', 'outback'].includes(w.def.id)
  if (balloons) {
    for (const [i, ink] of ['#ca4439', '#ec9c34', '#248989'].entries()) {
      const px = 1470 + i * 320
      const pz = 1020 + i * 300
      const k = 1.65 + 0.3 * i
      prop('balloon', px, H(px, pz) + 145 + i * 80, pz, k, k, k, ink)
    }
  }
  const floats = new THREE.Group()
  flush(floats, false)
  root.add(floats)
  let time = 0
  function animate(dt: number) {
    time += dt
    if (banks) banks.mesh.visible = alpine ? Math.hypot(lastX + 4070, lastZ - 1649) < NEAR_R + TILE : Math.abs(lastX + 1200) < NEAR_R + TILE / 2 && Math.abs(lastZ - 1600) < NEAR_R + TILE
    beck?.update(lastX, lastZ, dt)
    roos?.(lastX, lastZ, dt)
    turnMill?.(lastX, lastZ, dt)
    ferry?.update(lastX, lastZ, time)
    trawler?.update(lastX, lastZ, time, dt > 0)
    borderTrain?.update(lastX,lastZ,time)
    steam?.update(lastX, lastZ, time)
    traffic?.(lastX, lastZ, time)
    moving(lastX,lastZ,time)
    if (cascade) cascade.clock.value = time
    signs.update(lastX, lastZ)
    // Keep each boat close to its mooring. Animate one instanced batch
    // without re-uploading static matrices in reduced-motion mode.
    if (dt > 0) for (const [mesh, initial] of sails) {
      if (!mesh.visible || !mesh.parent?.visible) continue
      const drift = mesh.name === 'felucca' ? 13 : mesh.name === 'sailboat' ? 3.2 : .38
      const m = mesh.instanceMatrix.array
      for (let i = 0; i < m.length; i += 16) {
        const phase = initial[i + 12] * 0.41
        m[i + 12] = initial[i + 12] + drift * Math.sin(time * 0.14 + phase)
        m[i + 13] = initial[i + 13] + 0.07 * Math.sin(time * 1.2 + phase)
      }
      mesh.instanceMatrix.needsUpdate = true
    }
    if (crossing) {
      // The train clears the visible span before the next departure.
      const leg = (time + 23) / 95
      const offset = (leg % 1) * 95 * 11 - 325
      // Alternate traversals without a visible reversal on the viaduct.
      const direction = Math.floor(leg) % 2 ? -1 : 1
      train.visible = offset < 325 && Math.hypot(lastX - crossing.x, lastZ - crossing.z) < SET_R
      train.position.z = direction * offset
    }
    if (balloons) floats.position.set(Math.sin(time * 0.014) * 145, 12 * Math.sin(time * 0.058), Math.sin(time * 0.024) * 65)
  }
  // Include the skirt ring and the extra tile kept for streaming at
  // either edge of the horizon. Both far resolutions fit this grid.
  const horizon = 5500
  const across = Math.ceil(2 * horizon / TILE + 3)
  const addHorizon = horizonTiles(ground, land, TILE / FAR_STEP + 3, across ** 2)
  function buildFar(t: Tile, visible: boolean) {
    const build = terrainTile(t.ix * TILE, t.iz * TILE, TILE / t.step, t.step, w.heightAt, groundColour)
    t.far = addHorizon(build())
    t.far.visible = visible
  }
  // One side of the fine square can admit several 800 m tiles on the
  // same frame. Prepare their CPU buffers in the approach band and leave
  // the existing horizon untouched until the usual handoff at NEAR_R.
  let preparing: Tile | undefined
  function mountFine(t: Tile) {
    let mesh = t.ready
    if (!mesh) {
      const advance = t.draft ?? startFine(t)
      mesh = nearTile(advance())
    }
    t.ready = undefined
    t.draft = undefined
    t.near = mesh
    ground.add(mesh)
    if (t.far) t.far.visible = false
  }
  let built = false
  let streaming = false
  let lastX = NaN
  let lastZ = NaN
  let scanX = Infinity
  let scanZ = Infinity
  let filling = true
  function refreshTiles(x: number, z: number) {
    scanX = x
    scanZ = z
    // The full ridge remains visible. Only subpixel stonework changes, with
    // hysteresis at section boundaries when turning or crossing the valley.
    for (const { mesh, near, far } of walls) {
      const box = near.boundingBox!
      const dx = Math.max(0, box.min.x - x, x - box.max.x)
      const dz = Math.max(0, box.min.z - z, z - box.max.z)
      const limit = mesh.geometry === near ? 640 : 590
      mesh.geometry = dx * dx + dz * dz < limit * limit ? near : far
    }
    for (const section of sections) {
      const box = section.geometry.boundingBox!
      // Above 3.8 km a six-metre ribbon projects to about one pixel at
      // 720p. Preserve the land all the way to the mountain backdrop.
      const limit = section.material === mats.ourOver ? 950 : 3800
      section.visible = x >= box.min.x - limit && x <= box.max.x + limit &&
        z >= box.min.z - limit && z <= box.max.z + limit
    }
    // Fine ground and props near the rider; build the nearest missing tile (one a frame, all of them the first time)
    let todo: Tile | null = null
    let best = Infinity
    let ahead: Tile | null = null
    let margin = 160
    let closest = NEAR_R + 160
    preparing = undefined
    for (const t of tiles) {
      const d = Math.max(Math.abs(t.cx - x), Math.abs(t.cz - z)) - TILE / 2
      if (d > NEAR_R + TILE && (t.near || t.props || t.draft || t.ready)) retire(t)
      const nearOn = d < NEAR_R
      if (nearOn && !t.near && d < best) {
        best = d
        todo = t
      }
      if (!built && nearOn && !t.near) mountFine(t)
      if (!nearOn && !t.near && !t.ready && d < closest) {
        closest = d
        preparing = t
      }
      if (!built && d < PROPS_R && !t.props) {
        t.props = dressTile(t)
        if (streaming) onStream?.(t.props)
        root.add(t.props)
      }
      // A square horizon can admit a whole row of tiles at once.
      // Prebuild one per idle frame, including the coarse replacements
      // for fine tiles. Keep the fine mesh until its replacement is ready.
      if (!t.far) {
        if (!nearOn && !t.near && (d < horizon || (!built && d < horizon + 40))) {
          // Starts, seeks and unusually large movement still need coverage.
          buildFar(t, d < horizon)
        } else if (built) {
          const until = t.near ? NEAR_R - d : d - horizon
          if (until < margin) {
            margin = until
            ahead = t
          }
        }
      }
      if (t.near) t.near.visible = nearOn || !t.far
      const showFar = d < horizon && !t.near?.visible
      if (t.far) {
        t.far.visible = showFar
        if (d > horizon + TILE) {
          t.far.release()
          t.far = null
        }
      }
      if (t.props) t.props.visible = d < PROPS_R
    }
    filling = !built || !!todo || !!ahead
    if (built && todo) {
      mountFine(todo)
    } else if (built) {
      // Props for the nearest tile without them
      let pt: Tile | null = null
      let pd = Infinity
      for (const t of tiles) {
        const d = Math.max(Math.abs(t.cx - x), Math.abs(t.cz - z)) - TILE / 2
        if (d < PROPS_R && !t.props && d < pd) {
          pd = d
          pt = t
        }
      }
      if (pt) {
        filling = true
        pt.props = dressTile(pt)
        onStream?.(pt.props)
        root.add(pt.props)
      } else if (ahead) buildFar(ahead, false)
    }
    for (const st of sets) st.g.visible = alpine || outback || w.def.id === 'canaries' || Math.hypot(st.x - x, st.z - z) < SET_R
    let nearbyTrees = 0
    for (const [mesh, { k, reach, far, transition }] of batches) {
      if (!mesh.parent?.visible) continue
      const { center, radius } = mesh.boundingSphere!
      let distance = Math.hypot(center.x - x, center.z - z) - radius
      const box = mesh.boundingBox
      if (box && distance < 150 && (transition || far)) {
        const dx = Math.max(0, box.min.x - x, x - box.max.x)
        const dz = Math.max(0, box.min.z - z, z - box.max.z)
        distance = Math.max(distance, Math.sqrt(dx * dx + dz * dz))
      }
      if (distance < 27 && TREES.has(k)) nearbyTrees += mesh.count
      const detailReach = reach < 350 && !HEROES.has(k) ? reach * (1 - .24 * pressure) : reach
      mesh.visible = distance < detailReach && (k !== 'fawn' || season === 'spring' || season === 'summer') && (season !== 'winter' || k !== 'wild-bank' && k !== 'dry-bank' && k !== 'wildflowers' && k !== 'flower-drift') &&
        (k !== 'tajinaste' || season === 'spring' || season === 'summer')
      transition?.(distance * (1 + .42 * pressure))
      if (far) mesh.geometry = shape(distance < (k === 'watchtower' ? 600 : 105) ? k : far)
    }
    wooded = nearbyTrees >= 12
    built = true
  }

  const crowdRoad = fjord || sakura ? w.roads.get('south') : vineyardRide ? w.roads.get('vignoble') : undefined
  let fans = crowdRoad ? roadsideFans(root, crowdRoad.track, ride, origin, H, painted, sakura ? 'japan' : fjord ? 'norway' : 'jura') : undefined
  if (broadcast && !fans?.count) {
    fans?.dispose()
    const stops = routeStops(ride, origin, (x, z, y) => {
      const ground = H(x, z)
      return ground > districtWaterAt(w.def, x, z) + .3 && Math.abs(ground - y) < .44 &&
        w.roadNear(x, z).d > 4 && Math.abs(H(x + .4, z) - H(x - .4, z)) < .2 &&
        Math.abs(H(x, z + .4) - H(x, z - .4)) < .2
    })
    fans = roadsideFans(root, ride, ride, origin, H, painted, w.def.id, stops)
  }
  const petals = sakura && crowdRoad && season !== 'winter' ? blossomDrift(root, crowdRoad.track, painted) : null
  let wooded = false
  let pressure = 0
  let shelter = 0
  function update(s: number, dt = 0, elevation = 45, fair = true) {
    const p = trackAt(ride, Math.max(0, Math.min(ride.total, s)))
    const x = p.x + origin.x
    const z = p.z + origin.z
    if (!(Math.hypot(x - lastX, z - lastZ) < 300)) built = false
    lastX = x
    lastZ = z
    // Finish pending tile work on consecutive frames. Once caught up,
    // a metre of travel is enough precision for the 50 m tree fade.
    // Animation, lighting and contact shadows continue on every draw.
    if (!built || filling || (x - scanX) ** 2 + (z - scanZ) ** 2 >= 1) refreshTiles(x, z)
    if (preparing && !filling) {
      const t = preparing
      const advance = t.draft ??= startFine(t)
      // Row cost depends on road density. Yield after about 1 ms or
      // six rows, whichever comes first. A seek can finish in mountFine.
      const deadline = performance.now() + 1
      let geo
      for (let row = 0; row < 6; row++) {
        geo = advance(1)
        if (geo || performance.now() >= deadline) break
      }
      if (geo) {
        t.ready = nearTile(geo)
        t.draft = undefined
        preparing = undefined
        filling = true
      }
    }
    fans?.update(s, dt)
    petals?.update(x, z, time)
    living.update(x,z,dt,elevation,season)
    highRoad?.update(x,z)
    shelter = living.cover(x, p.y + ride.baseAlt, z)
    lamp.setElevation(Math.min(elevation, 12 - 12 * shelter), dt)
    const target = season === 'winter' && fair ? .93 : 0
    freshSnow.value = THREE.MathUtils.damp(freshSnow.value, target, target ? .019 : .046, dt)
    festival?.update(x,z,time,elevation)
    mist?.update(dt, elevation)
    birds.update(x, z, dt, fair && elevation > 8)
    contacts.update(x, z, elevation)
    village.update(x, z, dt, season, elevation)
    animate(dt)
  }
  update(0)
  streaming = true

  return {
    ...(fans && { callerAt: fans.callerAt, roadsideCrowd: fans.roadsideCrowd }),
    // These can first arrive in a later tile. Compile with the same
    // geometry and instancing as addBatch, without adding anything to the
    // visible scene or allocating per-tile instance buffers.
    shaderSamples() {
      const samples: THREE.InstancedMesh[] = []
      const sample = (k: Shape, material: THREE.Material) => {
        const mesh = new THREE.InstancedMesh(shape(k), material, 1)
        mesh.setColorAt(0, new THREE.Color(1, 1, 1))
        mesh.receiveShadow = true
        samples.push(mesh)
      }
      sample('boulder', vergeStone)
      if (wood && style) sample('rail', wood)
      if (kit.sea || lake) sample('sailboat', canvas)
      if (hasDeer(w.def.id)) sample('roe', village.material('roe', painted))
      if (frontage) sample('tile-house', village.material('tile-house', frontage))
      return samples
    },
    pavement: asphalt ? roadHeight(asphalt.geometry, root.position.x, root.position.y, root.position.z) : undefined,
    get trees() { return trees },
    get houses() { return houses },
    update,
    get eclipse(){return living.eclipse},
    get shelter(){return shelter},
    get sound(){return living.sound | (wooded ? SCAPE.wood : 0)},
    setStormGlow(value) { reflection.uniforms.stormGlow.value = value },
    setPressure(value) { pressure = value },
    groundY: (x,z) => H(x+origin.x,z+origin.z)-ride.baseAlt,
    aimLamp: lamp.aim,
    repaint(next) {
      season = next
      for (const repaint of iceCaps) repaint(next)
      filling = true
      for (const [mesh, original] of seasonal) recolour(mesh, original)
    },
    dispose() {
      fans?.dispose()
      petals?.dispose()
      lamp.material.dispose()
      highRoad?.dispose()
      living.dispose()
      reflection.dispose()
      festival?.dispose()
      village.dispose()
      birds.dispose()
      contacts.dispose()
      for (const { mesh, near, far } of walls) {
        // The root traversal below releases the active geometry.
        if (mesh.geometry === near) far.dispose()
        else near.dispose()
      }
      for (const t of tiles) t.ready?.geometry.dispose()
      world.remove(root)
      if (backdrop) world.remove(backdrop)
      root.traverse((o) => {
        if (o instanceof THREE.InstancedMesh) o.dispose()
        else if (o instanceof THREE.Mesh) o.geometry.dispose()
      })
      backdrop?.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose()
          ;(o.material as THREE.Material).dispose()
        }
      })
      for (const g of detail.values()) g.dispose()
      for (const g of shapes.values()) g.dispose()
      for (const g of silhouettes.values()) g.dispose()
      for (const g of streetDetails.values()) g.dispose()
      signs.dispose()
      ferry?.dispose()
      trawler?.dispose()
      cascade?.material.dispose()
      beck?.dispose()
      mist?.dispose()
      borderTrain?.dispose()
      steam?.dispose()
      flowers.dispose()
      tussocks.dispose()
      vineyard?.dispose()
      lavender.dispose()
      painted.dispose()
      canopy.dispose()
      for (const { leaves, solidLeaves } of [sprays, rounded]) {
        leaves.dispose()
        solidLeaves.dispose()
      }
      branches.dispose()
      leafClusters.dispose()
      lit.dispose()
      canvas.dispose()
      brushwork?.dispose()
      land.dispose()
      hero.dispose()
      if (wood) wood.dispose()
      vergeStone.dispose()
      frontage?.dispose()
    },
  }
}

export type OpenWorldApi = {
  foundation: (k: Shape, x: number, z: number, scale: number, yaw: number) => number
  prop: (k: Shape, x: number, y: number, z: number, sx: number, sy: number, sz: number, ink: string, yaw?: number, lean?: number) => void
  rand: () => number
  H: (x: number, z: number) => number
  w: CompiledWorld
  glaciers?: Icefield | null
}
export type { Shape as OpenWorldShape }

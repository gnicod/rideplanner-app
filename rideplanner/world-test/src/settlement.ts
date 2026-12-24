// Fishing town architecture (amphitheatre houses, stone terrace walls, church & keeper's cottage),
// harbour marina + breakwater + moored sailboats + animated colourful wooden fishing trawlers,
// headland lighthouse with rotating night beacon & volumetric sea beam, long-range golden harbour lanterns,
// gorge boulders & sea stacks, Romanesque arched stone railway viaduct + moving regional express train,
// bistro café terraces, pastures with cows & sheep, circling coastal gulls, and 12 gouache tree species.
import * as THREE from 'three'
import { addHouse, houseKind, resolveStyle, TriBuilder, type HouseOut, type Rect } from '@terrae/engine/tooling/shared/buildings'
import { addChurch, churchStyleFor } from '@terrae/engine/tooling/shared/churches'
import { HOUSE_STYLES, type HouseZone } from '@terrae/engine/tooling/shared/zones'
import { createHouseMaterial } from '@terrae/engine/tooling/v2-scene/cell-buildings'
import { bladeGeometry, bladeMaterial, buildExtras } from '@terrae/engine/tooling/shared-scene/extras-scene'
import type { WorldExtra } from '@terrae/engine/tooling/shared-scene/extras-source'
import { LAMP_H, packLamps, type LampSite } from '@terrae/engine/tooling/v2/street-lamps'
import { createLampLayer, type LampLayer } from '@terrae/engine/tooling/v2-scene/street-lamp-layer'
import { LIFE_KIT } from '@terrae/engine/tooling/shared-scene/life-scene'
import { ALL_SEASONS, SEASON_BIT } from '@terrae/engine/tooling/shared/life'
import { createTreeMats, type TreeMats } from '@terrae/engine/tooling/v2-scene/cell-trees'
import { shadeAttribute } from '@terrae/engine/tooling/v2-scene/tree-light'
import { pickOf, seasonLook, treeLook, type Season } from '@terrae/engine/tooling/shared/season'
import type { Species } from '@terrae/engine/tooling/shared/trees'
import { LIFE_UNIFORMS, makeToon, seeded, tintWhiteOnly } from '@terrae/engine/tooling/shared-scene/gouache'
import { NIGHT_UNIFORMS } from '@terrae/engine/tooling/v2-scene/painted-night'
import { runSync } from '@terrae/engine/tooling/shared/steps'
import { Tris } from '@terrae/engine/tooling/shared-scene/rail-scene'
import {
  forestPatchAt,
  groundHeight,
  nearestRoadPoint,
  QUAY_TOP_Y,
  QUAY_WALL_Z,
  QUAY_X0,
  QUAY_X1,
  riverCenterX,
  riverHalfWidth,
  riverWaterY,
  shorelineZ,
  type RoadSample,
} from './landscape'

const UP = new THREE.Vector3(0, 1, 0)
const Z3 = new THREE.Vector3()

export interface SettlementHandle {
  group: THREE.Group
  unlitGroup: THREE.Group
  lamps: LampLayer
  setSeason(season: Season): void
  update(dt: number, t: number, eveningAmt: number): void
  dispose(): void
}

function pushTri(
  T: Tris,
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number },
  c: { x: number; y: number; z: number },
  col: THREE.Color,
) {
  T.p.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
  T.c.push(col.r, col.g, col.b, col.r, col.g, col.b, col.r, col.g, col.b)
}

/** Build a stylized painted Mediterranean wooden fishing boat (`pointu` / coastal trawler) */
function buildTrawlerGeometry(): THREE.BufferGeometry {
  const T = new Tris()
  const WHITE = new THREE.Color('#ffffff') // tinted per instance hull colour via tintWhiteOnly
  const CREAM = new THREE.Color('#f4efe4')
  const DECK = new THREE.Color('#b68b5e')
  const TIMBER = new THREE.Color('#705033')
  const GLASS = new THREE.Color('#233242')
  const MAST = new THREE.Color('#d8c39e')
  const BUOY = new THREE.Color('#e05338')

  // Flared wooden hull with pointed bow (+x) and rounded cruiser stern (-x)
  const hullRing = (y: number, lenScale: number, beamScale: number) => [
    { x: 4.8 * lenScale, y, z: 0 },
    { x: 2.6 * lenScale, y, z: 1.32 * beamScale },
    { x: -0.6 * lenScale, y, z: 1.52 * beamScale },
    { x: -3.4 * lenScale, y, z: 1.24 * beamScale },
    { x: -4.4 * lenScale, y, z: 0.62 * beamScale },
    { x: -4.4 * lenScale, y, z: -0.62 * beamScale },
    { x: -3.4 * lenScale, y, z: -1.24 * beamScale },
    { x: -0.6 * lenScale, y, z: -1.52 * beamScale },
    { x: 2.6 * lenScale, y, z: -1.32 * beamScale },
  ]
  const keel = hullRing(-0.45, 0.84, 0.68)
  const gunwale = hullRing(0.68, 1.0, 1.0)
  const cap = hullRing(0.82, 1.02, 1.03)
  for (let i = 0; i < keel.length; i++) {
    const j = (i + 1) % keel.length
    T.quad(keel[i], keel[j], gunwale[j], gunwale[i], WHITE)
    T.quad(gunwale[i], gunwale[j], cap[j], cap[i], CREAM)
  }
  // Planked teak deck
  const centerDeck = { x: -0.4, y: 0.66, z: 0 }
  for (let i = 0; i < gunwale.length; i++) {
    const j = (i + 1) % gunwale.length
    pushTri(T, centerDeck, gunwale[j], gunwale[i], DECK)
  }
  // Forward wheelhouse cabin, visor roof, dark windows & orange lifebuoy
  T.box(0.55, 1.38, 0, 1, 0, 1.35, 0.68, 0.92, CREAM)
  T.box(0.62, 2.1, 0, 1, 0, 1.48, 0.07, 1.02, TIMBER)
  T.box(1.92, 1.56, 0, 1, 0, 0.05, 0.26, 0.76, GLASS)
  for (const sd of [-1, 1]) {
    T.box(0.58, 1.56, 0.94 * sd, 1, 0, 0.98, 0.25, 0.04, GLASS)
    T.box(-0.2, 1.25, 0.96 * sd, 1, 0, 0.26, 0.26, 0.07, BUOY)
  }
  // Wooden mast, cross-tree derrick boom & aft net winch
  T.box(1.55, 3.05, 0, 1, 0, 0.08, 1.65, 0.08, MAST)
  T.box(1.55, 3.85, 0, 1, 0, 0.06, 0.06, 0.85, MAST)
  T.box(-1.1, 2.25, 0, 0.86, 0, 1.55, 0.06, 0.06, TIMBER)
  T.box(-2.35, 0.92, 0, 1, 0, 0.55, 0.28, 0.72, TIMBER)

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(T.p, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(T.c, 3))
  geo.computeVertexNormals()
  return geo
}

/** Build the entire fishing town, harbour, landmarks, trees, herds, flocks, terraces, arched railway viaduct & evening lights */
export function buildSettlement(road: readonly RoadSample[], season0: Season): SettlementHandle {
  const group = new THREE.Group()
  const unlitGroup = new THREE.Group()
  unlitGroup.userData.lookSkip = true
  const toon = makeToon()
  const rnd = seeded(202612)

  // ---------- 1. Fishing Town Amphitheatre Houses, Harbourside Church & Lighthouse Keeper's Cottage ----------
  const G = new TriBuilder(true)
  const provStyle = resolveStyle(HOUSE_STYLES.provence)
  const basqueStyle = resolveStyle(HOUSE_STYLES.basque)
  const houseSites: Array<{ rect: Rect; zone: HouseZone; out: HouseOut }> = []

  // Waterfront & hillside rows stepping organically up from the stone quay esplanade (x: 10..184, z: -5..-108)
  const rows: Array<{ z: number; x0: number; x1: number; step: number; levels: [number, number] }> = [
    { z: -4.5, x0: 12, x1: 180, step: 14.2, levels: [2, 4] },
    { z: -23, x0: 8, x1: 186, step: 15.5, levels: [2, 3] },
    { z: -43, x0: 16, x1: 178, step: 16.8, levels: [2, 3] },
    { z: -65, x0: 24, x1: 168, step: 18.5, levels: [1, 3] },
    { z: -88, x0: 36, x1: 156, step: 20.5, levels: [1, 2] },
    { z: -110, x0: 52, x1: 142, step: 23, levels: [1, 2] },
  ]

  for (let ri = 0; ri < rows.length; ri++) {
    const row = rows[ri]
    for (let x = row.x0; x <= row.x1; x += row.step + (rnd() - 0.5) * 3.0) {
      // Open sunny church parvis & village fountain plaza around (x = 94, z = -25)
      if (Math.hypot(x - 94, row.z + 25) < 22) continue
      const z = row.z + (ri === 0 ? (rnd() - 0.5) * 1.4 : (rnd() - 0.5) * 4.0)
      const w = 9.2 + rnd() * 4.8
      const d = 7.2 + rnd() * 3.2
      const yaw = ri === 0 ? (rnd() - 0.5) * 0.08 : (rnd() - 0.5) * 0.22
      const ux = Math.cos(yaw), uz = Math.sin(yaw)
      const rect: Rect = { cx: x, cz: z, w, d, ux, uz }
      const baseH = (px: number, pz: number) => (ri === 0 ? Math.max(QUAY_TOP_Y, groundHeight(px, pz)) : groundHeight(px, pz))
      const corners = [
        baseH(x - w * 0.5, z - d * 0.5),
        baseH(x + w * 0.5, z - d * 0.5),
        baseH(x + w * 0.5, z + d * 0.5),
        baseH(x - w * 0.5, z + d * 0.5),
        baseH(x, z),
      ]
      if (Math.min(...corners) < 1.2) continue
      if (nearestRoadPoint(road, x, z).dist < d * 0.5 + 4.8) continue
      const levels = row.levels[0] + Math.floor(rnd() * (row.levels[1] - row.levels[0] + 1))
      const useBasque = rnd() < 0.26
      const zone: HouseZone = useBasque ? 'basque' : 'provence'
      const out: HouseOut = {}
      addHouse(G, useBasque ? basqueStyle : provStyle, {
        rect,
        levels,
        kind: houseKind(rect, levels),
        ground: corners,
        rnd,
        details: true,
        frames: true,
        out,
      })
      houseSites.push({ rect, zone, out })
    }
  }

  // Lighthouse keeper's whitewashed stone cottage nestled beside the headland beacon
  {
    const kx = 244, kz = 98
    const rect: Rect = { cx: kx, cz: kz, w: 10.5, d: 7.5, ux: Math.cos(0.32), uz: Math.sin(0.32) }
    const corners = [
      groundHeight(kx - 5, kz - 3.5),
      groundHeight(kx + 5, kz - 3.5),
      groundHeight(kx + 5, kz + 3.5),
      groundHeight(kx - 5, kz + 3.5),
      groundHeight(kx, kz),
    ]
    const out: HouseOut = {}
    addHouse(G, basqueStyle, { rect, levels: 2, kind: houseKind(rect, 2), ground: corners, rnd, details: true, frames: true, out })
    houseSites.push({ rect, zone: 'basque', out })
  }

  // Harbourside Romanesque parish church & bell tower overlooking the village fountain square & fishing port
  const churchRect: Rect = { cx: 95, cz: -33, w: 23, d: 12, ux: 1, uz: 0.05 }
  const churchGround = [
    groundHeight(83.5, -39),
    groundHeight(106.5, -39),
    groundHeight(106.5, -27),
    groundHeight(83.5, -27),
    groundHeight(95, -33),
  ]
  addChurch(G, churchStyleFor('provence', 3.08, 42.52), {
    rect: churchRect,
    ground: churchGround,
    towerH: 31,
    rnd,
    details: true,
    towerEnd: -1,
  })

  const bldGeo = new THREE.BufferGeometry()
  bldGeo.setAttribute('position', new THREE.Float32BufferAttribute(G.p, 3))
  bldGeo.setAttribute('color', new THREE.Float32BufferAttribute(G.c, 3))
  bldGeo.setAttribute('aWin', new THREE.Float32BufferAttribute(G.w ?? [], 4))
  bldGeo.computeVertexNormals()
  const bldMesh = new THREE.Mesh(bldGeo, createHouseMaterial())
  bldMesh.castShadow = true
  bldMesh.receiveShadow = true
  bldMesh.userData.kind = 'buildings'
  group.add(bldMesh)

  // ---------- 2. Harbour Piers, Moored Sailboats, Breakwater, Headland Lighthouse, Watchtower, Fountain & Turbines ----------
  const LH_X = 256
  const LH_Z = 114
  const LH_H = 28
  const lhBaseY = groundHeight(LH_X, LH_Z)

  const extrasList: WorldExtra[] = [
    // Marina polygon kept 11 m seaward of QUAY_WALL_Z and 22 m inside the east quay wall so zero boats crowd the shore!
    { kind: 'marina', id: 'm1', line: [[22, 28], [166, 28], [166, 98], [22, 98], [22, 28]], tags: {} },
    // Three spacious timber fishing piers rooted flush against the stone quay seawall (QUAY_WALL_Z = 16.5)
    { kind: 'pier', id: 'p1', line: [[44, QUAY_WALL_Z], [44, 86]], tags: { width: '3.2' } },
    { kind: 'pier', id: 'p2', line: [[96, QUAY_WALL_Z], [96, 94]], tags: { width: '3.6' } },
    { kind: 'pier', id: 'p3', line: [[146, QUAY_WALL_Z], [146, 84]], tags: { width: '3.2' } },
    // Protective outer stone rubble-mound harbour breakwater & concrete boat slipway
    { kind: 'breakwater', id: 'bw1', line: [[208, 104], [156, 128], [72, 134]], tags: {} },
    { kind: 'slipway', id: 'sl1', line: [[16, QUAY_WALL_Z - 0.5], [16, 30]], tags: { width: '4.6' } },
    // Iconic red-and-white striped coastal lighthouse crowning the rocky eastern headland
    { kind: 'lighthouse', id: 'lh1', point: [LH_X, LH_Z], tags: { height: String(LH_H) } },
    // Medieval stone harbour watchtower (Fort Saint-Elme / Collioure style) guarding the quay entrance
    { kind: 'tower', id: 'tw1', point: [192, 22], tags: { 'tower:type': 'watchtower', height: '14' } },
    // Village square tiered stone fountain, riverside lavoir & mountain wayside shrine
    { kind: 'fountain', id: 'fn1', point: [76, -20], tags: { size: '5.0' } },
    { kind: 'lavoir', id: 'lv1', point: [-24, -44], tags: { size: '6.5' } },
    { kind: 'wayside_shrine', id: 'ws1', point: [232, -68], tags: {} },
    // Closed dry-stone pasture paddock in the western river valley + headland stone wall
    { kind: 'wall', id: 'wl1', line: [[-245, -64], [-172, -60], [-168, -122], [-242, -126], [-245, -64]], tags: { wall: 'dry_stone' } },
    { kind: 'wall', id: 'wl3', line: [[218, 56], [236, 88], [248, 106]], tags: { wall: 'dry_stone' } },
    // Three wind turbines turning gracefully on the high western mountain ridge
    { kind: 'wind_turbine', id: 'wt1', point: [-390, -420], tags: { height: '115' } },
    { kind: 'wind_turbine', id: 'wt2', point: [-285, -485], tags: { height: '120' } },
    { kind: 'wind_turbine', id: 'wt3', point: [-505, -495], tags: { height: '110' } },
  ]

  const extrasOut = buildExtras({
    extras: extrasList,
    groundY: (x, z) => (z > shorelineZ(x) + 0.8 ? 0 : groundHeight(x, z)),
    owns: () => true,
    roadDist: () => 40,
    countryAt: () => 'FR',
    lean: false,
    seed: 91,
  })
  if (extrasOut.props) {
    const propMesh = new THREE.Mesh(extrasOut.props, toon({ vertexColors: true }))
    propMesh.castShadow = true
    propMesh.receiveShadow = true
    propMesh.userData.kind = 'buildings'
    group.add(propMesh)
  }
  if (extrasOut.cables) {
    // Keep thin rigging wires out of the depth buffer so screen-space Ligne Claire ink outlines never thicken 1px mast stays!
    const cableMat = new THREE.LineBasicMaterial({
      color: 0x46505e,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    })
    const cableLines = new THREE.LineSegments(extrasOut.cables, cableMat)
    cableLines.renderOrder = 2
    group.add(cableLines)
  }
  const bladeTime = { value: 0 }
  let turbineBlades: THREE.InstancedMesh | null = null
  let bladeGeo: THREE.BufferGeometry | null = null
  let bladeMat: THREE.Material | null = null
  if (extrasOut.turbines.length) {
    bladeGeo = bladeGeometry()
    bladeMat = bladeMaterial(toon({ color: 0xf4f5f7, side: THREE.DoubleSide }), bladeTime)
    turbineBlades = new THREE.InstancedMesh(bladeGeo, bladeMat, extrasOut.turbines.length)
    const M = new THREE.Matrix4()
    const Q = new THREE.Quaternion()
    extrasOut.turbines.forEach((tb, i) => {
      Q.setFromAxisAngle(UP, -tb.yaw + Math.PI / 2)
      M.compose(new THREE.Vector3(tb.x, tb.y, tb.z), Q, new THREE.Vector3(tb.r, tb.r, tb.r))
      turbineBlades!.setMatrixAt(i, M)
    })
    turbineBlades.instanceMatrix.needsUpdate = true
    turbineBlades.userData.kind = 'turbine blades'
    group.add(turbineBlades)
  }

  // ---------- 2b. Colourful Animated Mediterranean Wooden Fishing Trawlers & Gorge/Coast Limestone Rocks ----------
  const trawlerGeo = buildTrawlerGeometry()
  const trawlerMat = tintWhiteOnly(toon({ vertexColors: true }, true))
  const TRAWLER_SPOTS: Array<{ x: number; z: number; yaw: number; scale: number; col: string }> = [
    { x: 26, z: 46, yaw: 0.35, scale: 1.05, col: '#1f5ea8' },   // cobalt fishing boat inside west quay
    { x: 70, z: 58, yaw: 1.42, scale: 0.96, col: '#c93b2b' },   // vermilion pointu between piers 1 & 2
    { x: 124, z: 62, yaw: 1.72, scale: 1.08, col: '#2a8c76' },  // emerald trawler between piers 2 & 3
    { x: 34, z: 112, yaw: -0.28, scale: 1.18, col: '#d89228' }, // ochre trawler returning through harbour entrance
    { x: 178, z: 74, yaw: 2.35, scale: 1.0, col: '#2b6cb0' },   // deep blue boat inside breakwater
    { x: -12, z: 88, yaw: 0.62, scale: 1.14, col: '#b83d35' },  // crimson boat off river estuary mouth
    { x: 224, z: 168, yaw: -2.45, scale: 1.25, col: '#1f7a8c' },// teal offshore trawler rounding lighthouse point
  ]
  const trawlerMesh = new THREE.InstancedMesh(trawlerGeo, trawlerMat, TRAWLER_SPOTS.length)
  TRAWLER_SPOTS.forEach((b, i) => trawlerMesh.setColorAt(i, new THREE.Color(b.col)))
  trawlerMesh.castShadow = true
  trawlerMesh.receiveShadow = true
  trawlerMesh.frustumCulled = false
  trawlerMesh.userData.kind = 'buildings'
  group.add(trawlerMesh)

  // Sculpted faceted limestone gorge boulders & dramatic coastal sea stacks off the lighthouse headland
  const RK = new Tris()
  const addRock = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, hex: string, topHex: string) => {
    const cSide = new THREE.Color(hex)
    const cTop = new THREE.Color(topHex)
    const N = 7
    const rot0 = rnd() * Math.PI * 2
    const ring = (y: number, rScale: number) => {
      const pts: Array<{ x: number; y: number; z: number }> = []
      for (let k = 0; k < N; k++) {
        const a = rot0 + (k / N) * Math.PI * 2
        const j = 0.78 + rnd() * 0.44
        pts.push({ x: cx + Math.cos(a) * rx * rScale * j, y, z: cz + Math.sin(a) * rz * rScale * j })
      }
      return pts
    }
    const bot = ring(cy - ry * 0.6, 1.08)
    const mid = ring(cy + ry * 0.35, 0.86)
    const apex = { x: cx + (rnd() - 0.5) * rx * 0.3, y: cy + ry, z: cz + (rnd() - 0.5) * rz * 0.3 }
    for (let k = 0; k < N; k++) {
      const j = (k + 1) % N
      RK.quad(bot[k], bot[j], mid[j], mid[k], cSide)
      pushTri(RK, mid[k], mid[j], apex, cTop)
    }
  }
  // Sea stacks off the eastern lighthouse promontory & western cliff point
  for (const [sx, sz, r, h] of [
    [296, 148, 8.5, 9.5],
    [314, 162, 5.8, 6.2],
    [276, 168, 4.6, 4.8],
    [-215, 58, 5.2, 4.4],
  ]) {
    addRock(sx, 0, sz, r, h, r * 0.85, '#8c8378', '#b8ad9d')
  }
  // White-water river boulders lining the mountain torrent banks
  for (let z = -35; z > -680; z -= 18) {
    const rx = riverCenterX(z)
    const rw = riverHalfWidth(z)
    const wy = riverWaterY(z)
    for (const sd of [-1, 1]) {
      if (rnd() < 0.35) continue
      const bx = rx + sd * (rw - 1.2 + rnd() * 5.5)
      const bz = z + (rnd() - 0.5) * 9
      const rad = 1.1 + rnd() * 2.1
      addRock(bx, wy + rad * 0.25, bz, rad, rad * (0.65 + rnd() * 0.45), rad * 0.9, '#8b857e', '#b7afa3')
    }
  }
  const rockGeo = new THREE.BufferGeometry()
  rockGeo.setAttribute('position', new THREE.Float32BufferAttribute(RK.p, 3))
  rockGeo.setAttribute('color', new THREE.Float32BufferAttribute(RK.c, 3))
  rockGeo.computeVertexNormals()
  const rockMesh = new THREE.Mesh(rockGeo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }))
  rockMesh.castShadow = true
  rockMesh.receiveShadow = true
  rockMesh.userData.kind = 'buildings'
  group.add(rockMesh)

  // ---------- 3. Swan-Neck Street Lamps (visible day & night) + Long-Range Dusk/Night Harbour Illumination & Lighthouse Beam ----------
  const lamps = createLampLayer({ pools: true })
  lamps.posts.userData.lookSkip = true
  if (lamps.pools) lamps.pools.userData.lookSkip = true
  const lampSites: LampSite[] = []
  const glowHalos: Array<{ x: number; y: number; z: number; r: number; g: number; b: number; size: number }> = []

  // Quay promenade lamps, bridge parapet lamps & town square lamps
  for (let x = 14; x <= 182; x += 14) {
    const lz = QUAY_WALL_Z - 1.35
    const ly = QUAY_TOP_Y
    lampSites.push({ x, y: ly, z: lz, yaw: Math.PI, tone: 0.08 }) // warm golden sodium facing the esplanade
    glowHalos.push({ x, y: ly + LAMP_H, z: lz - 1.1, r: 1.0, g: 0.72, b: 0.34, size: 7.5 })
    // Reflected golden shimmer on the harbour water below the quay wall
    glowHalos.push({ x, y: 0.28, z: QUAY_WALL_Z + 2.8, r: 1.0, g: 0.66, b: 0.28, size: 9.5 })
  }
  for (let i = 36; i < 310; i += 10) {
    const rs = road[Math.min(road.length - 1, i)]
    if (rs.x > 8 && rs.x < 186) continue // quay already has dedicated esplanade lamps
    const side = ((i - 36) / 10) % 2 === 0 ? -1 : 1
    const nx = -rs.tz * side
    const nz = rs.tx * side
    const off = rs.bridge ? 4.79 : 4.85
    const lx = rs.x + nx * off
    const lz = rs.z + nz * off
    const ly = rs.bridge ? rs.y + 1.01 : Math.max(rs.y - 0.05, groundHeight(lx, lz))
    const yaw = Math.atan2(-nx, -nz)
    lampSites.push({ x: lx, y: ly, z: lz, yaw, tone: 0.15 })
    glowHalos.push({ x: lx - nx * 1.0, y: ly + LAMP_H, z: lz - nz * 1.0, r: 1.0, g: 0.7, b: 0.34, size: 7.0 })
  }
  lamps.set(packLamps(lampSites))
  lamps.posts.visible = true

  // Pier-head navigation beacons (port red / starboard green), warm bistro string-light glows & moored boat anchor lights
  glowHalos.push({ x: 44, y: 2.4, z: 86, r: 1.0, g: 0.24, b: 0.18, size: 6.5 })
  glowHalos.push({ x: 98, y: 2.4, z: 94, r: 1.0, g: 0.78, b: 0.38, size: 7.0 })
  glowHalos.push({ x: 152, y: 2.4, z: 84, r: 0.22, g: 0.95, b: 0.48, size: 6.5 })
  glowHalos.push({ x: 72, y: 3.2, z: 134, r: 0.2, g: 0.95, b: 0.48, size: 8.5 }) // breakwater entry beacon
  for (const bx of [36, 68, 122, 154]) {
    glowHalos.push({ x: bx, y: QUAY_TOP_Y + 2.4, z: 2.2, r: 1.0, g: 0.76, b: 0.4, size: 9.0 })
  }
  for (const tr of TRAWLER_SPOTS) {
    glowHalos.push({ x: tr.x, y: 2.3, z: tr.z, r: 1.0, g: 0.82, b: 0.48, size: 5.8 })
  }
  // Intense golden lantern core inside the headland lighthouse cupola
  const lhLanternY = lhBaseY + LH_H + 1.5
  glowHalos.push({ x: LH_X, y: lhLanternY, z: LH_Z, r: 1.0, g: 0.88, b: 0.55, size: 22.0 })

  // Single additive billboard sprite batch for all long-range dusk/night harbour halos (visible up to 1400 m!)
  const eveningU = { value: 0 }
  {
    const HP: number[] = []
    const HUV: number[] = []
    const HCOL: number[] = []
    const HSZ: number[] = []
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]
    for (const h of glowHalos) {
      for (const [u, v] of corners) {
        HP.push(h.x, h.y, h.z)
        HUV.push(u, v)
        HCOL.push(h.r, h.g, h.b)
        HSZ.push(h.size)
      }
    }
    const hGeo = new THREE.BufferGeometry()
    hGeo.setAttribute('position', new THREE.Float32BufferAttribute(HP, 3))
    hGeo.setAttribute('aCorner', new THREE.Float32BufferAttribute(HUV, 2))
    hGeo.setAttribute('aCol', new THREE.Float32BufferAttribute(HCOL, 3))
    hGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(HSZ, 1))
    const hMat = new THREE.ShaderMaterial({
      uniforms: { uEvening: eveningU },
      vertexShader: `
        attribute vec2 aCorner;
        attribute vec3 aCol;
        attribute float aSize;
        varying vec2 vUv;
        varying vec3 vCol;
        void main() {
          vUv = aCorner;
          vCol = aCol;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          mv.xy += aCorner * aSize * 0.5;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uEvening;
        varying vec2 vUv;
        varying vec3 vCol;
        void main() {
          float r2 = dot(vUv, vUv);
          if (r2 > 1.0) discard;
          float core = exp(-r2 * 14.0) * 1.45;
          float halo = pow(1.0 - r2, 2.4) * 0.42;
          gl_FragColor = vec4(vCol * (core + halo) * uEvening, 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    })
    const haloMesh = new THREE.Mesh(hGeo, hMat)
    haloMesh.frustumCulled = false
    haloMesh.renderOrder = 4
    unlitGroup.add(haloMesh)
  }

  // Revolving twin-beam volumetric lighthouse cone sweeping across the dusk/night Mediterranean sea
  const beamPivot = new THREE.Group()
  beamPivot.position.set(LH_X, lhLanternY, LH_Z)
  {
    const coneLen = 290
    const coneRad = 26
    const cGeo = new THREE.ConeGeometry(coneRad, coneLen, 20, 1, true)
    cGeo.translate(0, -coneLen / 2, 0)
    cGeo.rotateX(-Math.PI / 2)
    const posAttr = cGeo.getAttribute('position') as THREE.BufferAttribute
    const distT = new Float32Array(posAttr.count)
    for (let i = 0; i < posAttr.count; i++) {
      distT[i] = Math.min(1, Math.abs(posAttr.getZ(i)) / coneLen)
    }
    cGeo.setAttribute('aDist', new THREE.BufferAttribute(distT, 1))
    const beamMat = new THREE.ShaderMaterial({
      uniforms: { uEvening: eveningU },
      vertexShader: `
        attribute float aDist;
        varying float vDist;
        varying vec3 vN;
        varying vec3 vV;
        void main() {
          vDist = aDist;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal);
          vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uEvening;
        varying float vDist;
        varying vec3 vN;
        varying vec3 vV;
        void main() {
          float edge = pow(abs(dot(vN, vV)), 1.6);
          float fall = pow(1.0 - vDist, 1.85);
          float intensity = edge * fall * 0.36 * uEvening;
          gl_FragColor = vec4(vec3(1.0, 0.87, 0.54) * intensity, 1.0);
        }`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const beamA = new THREE.Mesh(cGeo, beamMat)
    const beamB = new THREE.Mesh(cGeo, beamMat)
    beamB.rotation.y = Math.PI
    beamA.rotation.x = 0.055 // gentle downward tilt over the sea waves
    beamB.rotation.x = 0.055
    beamA.renderOrder = 5
    beamB.renderOrder = 5
    beamPivot.add(beamA, beamB)
    unlitGroup.add(beamPivot)
  }

  // ---------- 4. Living World: Bistro Terraces, Flags, Smoke, Laundry, Walkers, Gulls, Cows & Sheep ----------
  const {
    LifeCells, lifeMaterial, place, yawOf, C, STILL,
    PERSON, SHOULDER_R, SHIRTS, TROUSERS, SKINS, COW, COW_NECK, SHEEP, SHEEP_NECK, COATS,
    BIRD, PERCH, PUFF, FLAGS, addFlag, addTerrace, addLaundry,
  } = LIFE_KIT
  const lifeCells = new LifeCells(2800)

  // French tricolour flags by the church parvis, harbour master's quay & watchtower
  addFlag(lifeCells, new THREE.Vector3(82, groundHeight(82, -23), -23), FLAGS.FR!)
  addFlag(lifeCells, new THREE.Vector3(98, QUAY_TOP_Y, QUAY_WALL_Z - 1.2), FLAGS.FR!)
  addFlag(lifeCells, new THREE.Vector3(249, groundHeight(249, 108), 108), FLAGS.FR!)

  // Four sunny waterfront bistro café terraces along the cobblestone esplanade (z = 2.4, cleanly inland of road z = 9.5)
  for (const cx of [36, 68, 122, 154]) {
    const spots = [-2.7, 0, 2.7].map((u) => new THREE.Vector3(cx + u, QUAY_TOP_Y, 2.4))
    addTerrace(lifeCells, spots, 1, 0, rnd)
  }

  // Chimney smoke, perched ridge birds & Provençal laundry lines behind town cottages
  houseSites.forEach((h, idx) => {
    if (h.out.chimney && idx % 3 === 0) {
      const top = new THREE.Vector3(...h.out.chimney)
      const period = 6.5 + rnd() * 1.8
      const ph = rnd() * 40
      const grey = C('#ebeef2')
      for (let k = 0; k < 4; k++) {
        lifeCells.add(PUFF, new THREE.Matrix4().makeTranslation(top.x, top.y, top.z), grey, [5, ph + (k * period) / 4, 6.2, period], top, Z3, ALL_SEASONS)
      }
    }
    if (h.out.ridge && idx % 4 === 1) {
      const [p0, p1] = h.out.ridge
      for (let k = 0; k < 3; k++) {
        const u = 0.2 + rnd() * 0.6
        const pos = new THREE.Vector3(
          p0[0] + (p1[0] - p0[0]) * u,
          p0[1] + (p1[1] - p0[1]) * u + 0.02,
          p0[2] + (p1[2] - p0[2]) * u,
        )
        const M = place(pos, rnd() * Math.PI * 2)
        const ink = C('#2b2d33')
        lifeCells.add(PERCH.body, M, ink, STILL, pos, Z3, ALL_SEASONS)
        lifeCells.add(PERCH.head, M, ink, STILL, pos, Z3, ALL_SEASONS)
      }
    }
    if (idx % 5 === 2 && h.rect.cz < -22 && h.rect.cx < 200) {
      const cx = h.rect.cx
      const cz = h.rect.cz - h.rect.d * 0.5 - 2.2
      addLaundry(lifeCells, cx, cz, 1, 0, 0, -1, groundHeight(cx, cz), rnd)
    }
  })

  // Walkers strolling the stone quay coping & waving spectators cheering on the headland climb
  const addPerson = (x: number, y: number, z: number, fx: number, fz: number, opts: { wave?: number; walkLen?: number } = {}) => {
    const base = new THREE.Vector3(x, y, z)
    const M = place(base, yawOf(fx, fz), 0.95 + rnd() * 0.14)
    const shirt = SHIRTS[Math.floor(rnd() * SHIRTS.length)]
    const legs = TROUSERS[Math.floor(rnd() * TROUSERS.length)]
    const skin = SKINS[Math.floor(rnd() * SKINS.length)]
    const ph = rnd() * 35
    const anim: [number, number, number, number] = opts.walkLen ? [2, ph, opts.walkLen, 1.05 + rnd() * 0.35] : STILL
    const axis = opts.walkLen ? new THREE.Vector3(fx, 0, fz).normalize() : Z3
    lifeCells.add(PERSON.legs, M, legs, anim, base, axis, ALL_SEASONS)
    lifeCells.add(PERSON.torso, M, shirt, anim, base, axis, ALL_SEASONS)
    lifeCells.add(PERSON.head, M, skin, anim, base, axis, ALL_SEASONS)
    lifeCells.add(PERSON.armL, M, shirt, anim, base, axis, ALL_SEASONS)
    if (opts.wave) {
      lifeCells.add(PERSON.armR, M, shirt, [1, ph, opts.wave, 0], SHOULDER_R.clone().applyMatrix4(M), new THREE.Vector3(fx, 0, fz).normalize(), ALL_SEASONS)
    } else {
      lifeCells.add(PERSON.armR, M, shirt, anim, base, axis, ALL_SEASONS)
    }
  }

  for (const wx of [24, 52, 78, 106, 134, 164]) {
    addPerson(wx, QUAY_TOP_Y, QUAY_WALL_Z - 1.8, rnd() < 0.5 ? 1 : -1, 0, { walkLen: 7 + rnd() * 5 })
  }
  for (let i = 300; i < 395; i += 10) {
    const rs = road[i]
    const side = i % 2 === 0 ? 1 : -1
    const px = rs.x - rs.tz * 5.0 * side
    const pz = rs.z + rs.tx * 5.0 * side
    addPerson(px, groundHeight(px, pz), pz, rs.tz * side, -rs.tx * side, { wave: 2.2 + rnd() * 0.5 })
  }

  // Herds of sculpted Alpine/Normande cows & fluffy cloud-sheep grazing the western river meadows
  const cowCoats = COATS['alpine-valley']!
  for (const [hx, hz] of [[-175, -48], [-275, -148]]) {
    const coat = cowCoats[Math.floor(rnd() * cowCoats.length)].map(C)
    for (let k = 0; k < 8; k++) {
      const ax = hx + (rnd() - 0.5) * 36
      const az = hz + (rnd() - 0.5) * 30
      const ay = groundHeight(ax, az) - 0.04
      const yaw = rnd() * Math.PI * 2
      const P = new THREE.Vector3(ax, ay, az)
      const M = place(P, yaw, 0.94 + rnd() * 0.18)
      const ph = rnd() * 50
      const lateral = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion().setFromAxisAngle(UP, yaw))
      const neck = COW_NECK.clone().applyMatrix4(M)
      lifeCells.add(COW.body, M, coat[0], STILL, P, Z3, ALL_SEASONS)
      lifeCells.add(COW.patch, M, coat[1], STILL, P, Z3, ALL_SEASONS)
      for (const l of COW.legs) lifeCells.add(l, M, coat[0], STILL, P, Z3, ALL_SEASONS)
      lifeCells.add(COW.head, M, coat[2], [4, ph, -1.05, 0], neck, lateral, ALL_SEASONS)
      lifeCells.add(COW.muzzle, M, C('#cdbfb0'), [4, ph, -1.05, 0], neck, lateral, ALL_SEASONS)
    }
  }
  for (const [hx, hz] of [[-136, -108], [268, -68]]) {
    for (let k = 0; k < 11; k++) {
      const ax = hx + (rnd() - 0.5) * 26
      const az = hz + (rnd() - 0.5) * 22
      const ay = groundHeight(ax, az) - 0.03
      const yaw = rnd() * Math.PI * 2
      const P = new THREE.Vector3(ax, ay, az)
      const M = place(P, yaw, 0.92 + rnd() * 0.2)
      const ph = rnd() * 50
      const lateral = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion().setFromAxisAngle(UP, yaw))
      const wool = C(rnd() < 0.14 ? '#6a5f55' : '#f1ece0')
      const dark = C('#3a3330')
      lifeCells.add(SHEEP.body, M, wool, STILL, P, Z3, ALL_SEASONS)
      for (const l of SHEEP.legs) lifeCells.add(l, M, dark, STILL, P, Z3, ALL_SEASONS)
      lifeCells.add(SHEEP.head, M, dark, [4, ph, -0.95, 0], SHEEP_NECK.clone().applyMatrix4(M), lateral, ALL_SEASONS)
    }
  }

  // Circling flocks of white coastal gulls over the fishing boats, lighthouse & estuary, plus alpine hawks in the canyon
  const flocks: Array<{ x: number; z: number; h: number; n: number; gull: boolean }> = [
    { x: 96, z: 68, h: 23, n: 11, gull: true },
    { x: -38, z: 34, h: 20, n: 8, gull: true },
    { x: 256, z: 120, h: 32, n: 9, gull: true },
    { x: -95, z: -280, h: 54, n: 7, gull: false },
  ]
  for (const fl of flocks) {
    const centre = new THREE.Vector3(fl.x, Math.max(0, groundHeight(fl.x, fl.z)) + fl.h, fl.z)
    const speed = (0.26 + rnd() * 0.16) * (rnd() < 0.5 ? -1 : 1)
    const bodyCol = fl.gull ? C('#f5f7fa') : C('#343840')
    const wingCol = fl.gull ? C('#dfe5ee') : C('#343840')
    for (let b = 0; b < fl.n; b++) {
      const r = 11 + rnd() * 19
      const a = (b / fl.n) * Math.PI * 2 + rnd() * 0.5
      const pos = new THREE.Vector3(fl.x + Math.cos(a) * r, centre.y + (rnd() - 0.5) * 5, fl.z + Math.sin(a) * r)
      const sg = Math.sign(speed)
      const M = place(pos, yawOf((pos.z - fl.z) * sg, -(pos.x - fl.x) * sg), 1.35 + rnd() * 0.4)
      const ph = rnd() * 10
      lifeCells.add(BIRD.body, M, bodyCol, [6, ph, speed, 0], centre, Z3, ALL_SEASONS)
      lifeCells.add(BIRD.wingL, M, wingCol, [6, ph, speed, 0], centre, UP, ALL_SEASONS)
      lifeCells.add(BIRD.wingR, M, wingCol, [6, ph, speed, 0], centre, UP, ALL_SEASONS)
    }
  }

  const lifeMat = lifeMaterial(toon)
  const lifeMeshes = runSync(lifeCells.meshesSteps(lifeMat))
  for (const m of lifeMeshes) {
    m.receiveShadow = true
    group.add(m)
  }

  // ---------- 5. Gouache Trees across Esplanade, Mediterranean Hillsides, Riverbanks & Alpine Conifer Belt ----------
  const treeMats: TreeMats = createTreeMats()
  interface PlacedTree { x: number; y: number; z: number; s: number; rot: number; k: number }
  const bySpecies = new Map<Species, PlacedTree[]>()
  const putTree = (sp: Species, x: number, z: number, scale = 1, allowEsplanade = false) => {
    const coast = shorelineZ(x)
    if (z > coast - (allowEsplanade ? 1.8 : 5.0)) return
    const rx = riverCenterX(z)
    const rw = riverHalfWidth(z)
    if (z < 40 && Math.abs(x - rx) < rw + 5.0) return
    if (!allowEsplanade && x > QUAY_X0 - 2 && x < QUAY_X1 + 2 && z > -106 && z < QUAY_WALL_Z + 2) return
    if (Math.hypot(x - LH_X, z - LH_Z) < 18) return
    // Keep clear of the railway corridor around z ~ -158..-182
    if (Math.abs(z + 168) < 9.5 && x > -820 && x < 620) return
    if (!allowEsplanade && nearestRoadPoint(road, x, z).dist < 7.8) return
    const y = allowEsplanade ? QUAY_TOP_Y : groundHeight(x, z)
    if (y < 1.5 || y > 315) return
    let list = bySpecies.get(sp)
    if (!list) bySpecies.set(sp, (list = []))
    list.push({ x, y: y - 0.15, z, s: scale * (0.86 + rnd() * 0.34), rot: rnd() * Math.PI * 2, k: rnd() })
  }

  // Mediterranean date palms punctuating the stone harbour quay corners & church parvis
  for (const px of [10, 28, 86, 108, 170, 184]) putTree('palm', px, QUAY_WALL_Z - 2.2, 0.92, true)
  // Flame cypresses, umbrella stone-pines & silver olive groves framing the town & headland
  for (let i = 0; i < 34; i++) {
    putTree('cypress', 4 + rnd() * 255, -112 - rnd() * 88, 0.98)
    putTree('stone-pine', 182 + rnd() * 190, 45 - rnd() * 215, 1.04)
    putTree('olive', 190 + rnd() * 155, -10 - rnd() * 135, 1.0)
  }
  // Riparian weeping willows, Lombardy poplars, oaks & birches along the mountain riverbanks
  for (let z = -22; z > -620; z -= 14) {
    const rx = riverCenterX(z)
    const rw = riverHalfWidth(z)
    for (const sd of [-1, 1]) {
      const x = rx + sd * (rw + 9 + rnd() * 24)
      const sp: Species = rnd() < 0.32 ? 'willow' : rnd() < 0.52 ? 'poplar' : rnd() < 0.78 ? 'oak' : 'birch'
      putTree(sp, x, z + (rnd() - 0.5) * 8, 0.96)
    }
  }
  // Western valley pasture groves
  for (let i = 0; i < 85; i++) {
    const x = -620 + rnd() * 470
    const z = 10 - rnd() * 290
    putTree(rnd() < 0.45 ? 'oak' : rnd() < 0.75 ? 'beech' : 'stone-pine', x, z, 1.02)
  }
  // Dense alpine conifer forests clustered inside the dark `aWood` forest-floor groves (Tourmalet style, never lone pins on bright grass!)
  for (let i = 0; i < 1100; i++) {
    const x = -1020 + rnd() * 2040
    const z = -200 - rnd() * 880
    const y = groundHeight(x, z)
    if (y < 32 || y > 335) continue
    if (forestPatchAt(x, z, y) < 0.34) continue
    const sp: Species = y > 205 ? (rnd() < 0.55 ? 'larch' : 'spruce') : rnd() < 0.55 ? 'spruce' : rnd() < 0.85 ? 'fir' : 'beech'
    putTree(sp, x, z, 1.08)
  }

  const treeMeshes: Array<{ sp: Species; mesh: THREE.InstancedMesh; bareAttr: THREE.InstancedBufferAttribute; items: PlacedTree[] }> = []
  const M4 = new THREE.Matrix4()
  const Q4 = new THREE.Quaternion()
  const V3 = new THREE.Vector3()
  const S3 = new THREE.Vector3()

  for (const [sp, items] of bySpecies.entries()) {
    if (!items.length) continue
    const baseGeo = treeMats.species(sp).clone()
    baseGeo.setAttribute('aShade', shadeAttribute(treeMats.species(sp)))
    const fade = new Float32Array(items.length).fill(1)
    baseGeo.setAttribute('aFade', new THREE.InstancedBufferAttribute(fade, 1))
    const bare = new THREE.InstancedBufferAttribute(new Float32Array(items.length), 1)
    baseGeo.setAttribute('aBare', bare)

    const inst = new THREE.InstancedMesh(baseGeo, treeMats.treeLod, items.length)
    inst.customDepthMaterial = treeMats.depth
    inst.castShadow = true
    inst.receiveShadow = true
    inst.userData.kind = 'trees'
    items.forEach((t, idx) => {
      Q4.setFromAxisAngle(UP, t.rot)
      M4.compose(V3.set(t.x, t.y, t.z), Q4, S3.set(t.s, t.s, t.s))
      inst.setMatrixAt(idx, M4)
    })
    inst.instanceMatrix.needsUpdate = true
    group.add(inst)
    treeMeshes.push({ sp, mesh: inst, bareAttr: bare, items })
  }

  const paintTrees = (season: Season) => {
    const CCol = new THREE.Color()
    for (const tm of treeMeshes) {
      const zone = tm.sp === 'spruce' || tm.sp === 'fir' || tm.sp === 'larch' ? 'alps' : 'med'
      const lk = treeLook(seasonLook(season, zone), season, tm.sp)
      tm.items.forEach((t, idx) => {
        const h = (t.k * 7.31 + t.rot * 0.37) % 1
        if (h < lk.bareShare) {
          CCol.set(pickOf(lk.bare, t.k))
          tm.bareAttr.setX(idx, 1)
        } else if (1 - h < lk.blossomShare) {
          CCol.set(pickOf(lk.blossom, (t.k * 100) % 1))
          tm.bareAttr.setX(idx, 0)
        } else {
          CCol.set(pickOf(lk.colours, (t.k * 3) % 1))
          tm.bareAttr.setX(idx, 0)
        }
        tm.mesh.setColorAt(idx, CCol)
      })
      tm.bareAttr.needsUpdate = true
      if (tm.mesh.instanceColor) tm.mesh.instanceColor.needsUpdate = true
    }
    LIFE_UNIFORMS.lifeSeason.value = SEASON_BIT[season]
  }
  paintTrees(season0)

  // ---------- 6. Romanesque Multi-Arch Stone Alpine Railway Viaduct & Moving 4-Coach Regional Express Train ----------
  const railCtrl = [
    new THREE.Vector3(-820, 0, -182),
    new THREE.Vector3(-390, 0, -172),
    new THREE.Vector3(-78, 0, -162),
    new THREE.Vector3(185, 0, -158),
    new THREE.Vector3(580, 0, -175),
  ]
  const railCurve = new THREE.CatmullRomCurve3(railCtrl)
  const railPts = railCurve.getPoints(220)
  for (const p of railPts) {
    // Hold a grand level stone viaduct deck at y >= 31 m across the entire river gorge & lower valley!
    p.y = Math.max(31.0, groundHeight(p.x, p.z) + 0.55)
  }
  for (let pass = 0; pass < 5; pass++) {
    const ys = railPts.map((p) => p.y)
    for (let i = 1; i < railPts.length - 1; i++) railPts[i].y = ys[i - 1] * 0.25 + ys[i] * 0.5 + ys[i + 1] * 0.25
  }

  const RT = new Tris()
  const BALLAST = new THREE.Color('#847e75')
  const STEEL = new THREE.Color('#b8b5af')
  const V_STONE = new THREE.Color('#c2b7a4')
  const V_DARK = new THREE.Color('#9c9281')
  const V_COPE = new THREE.Color('#dcd4c4')
  const V_HALF_W = 2.45

  for (let i = 0; i + 1 < railPts.length; i++) {
    const a = railPts[i], b = railPts[i + 1]
    const dx = b.x - a.x, dz = b.z - a.z
    const len = Math.hypot(dx, dz) || 1
    const ux = dx / len, uz = dz / len
    const nx = -uz, nz = ux
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, mz = (a.z + b.z) / 2
    const gy = groundHeight(mx, mz)
    const onViaduct = my - gy > 2.4

    RT.box(mx, my - 0.18, mz, ux, uz, len / 2 + 0.05, 0.2, 2.05, BALLAST)
    for (const g of [-0.72, 0.72]) {
      RT.box(mx + nx * g, my + 0.08, mz + nz * g, ux, uz, len / 2 + 0.05, 0.07, 0.06, STEEL)
    }
    if (onViaduct) {
      // Moulded stone viaduct deck cornice & twin stone parapets
      RT.box(mx, my - 0.52, mz, ux, uz, len / 2 + 0.06, 0.24, V_HALF_W + 0.16, V_COPE)
      for (const sd of [-1, 1]) {
        RT.box(mx + nx * (V_HALF_W - 0.16) * sd, my + 0.42, mz + nz * (V_HALF_W - 0.16) * sd, ux, uz, len / 2 + 0.06, 0.36, 0.18, V_STONE)
      }
    }
  }

  // Sculpt true semicircular stone masonry arches & tapered piers wherever the railway spans above the river valley!
  const ARCH_SPAN_STEPS = 5
  for (let i = 0; i + ARCH_SPAN_STEPS < railPts.length; i += ARCH_SPAN_STEPS) {
    const a = railPts[i]
    const b = railPts[i + ARCH_SPAN_STEPS]
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2
    const deckY = (a.y + b.y) / 2
    const gyA = groundHeight(a.x, a.z)
    const gyB = groundHeight(b.x, b.z)
    const gyM = groundHeight(mx, mz)
    const clearH = deckY - Math.max(gyA, gyB, gyM)
    if (clearH < 3.2) continue

    const dx = b.x - a.x, dz = b.z - a.z
    const spanLen = Math.hypot(dx, dz) || 1
    const ux = dx / spanLen, uz = dz / spanLen
    const nx = -uz, nz = ux

    // Tapered stone pier at `a`
    const footY = Math.min(gyA, gyM) - 2.5
    const pierTop = deckY - 0.65
    const pierCy = (pierTop + footY) / 2
    const pierHy = (pierTop - footY) / 2
    RT.box(a.x, pierCy, a.z, ux, uz, 1.35, pierHy, V_HALF_W + 0.18, V_DARK)

    // Semicircular Romanesque arch spandrel & soffit barrel between `a` and `b`
    const archR = Math.min((spanLen - 2.4) * 0.5, clearH * 0.65)
    const springY = deckY - 0.85 - archR
    const SEG = 8
    const u0Clear = 1.25 / spanLen
    const u1Clear = 1 - 1.25 / spanLen
    for (let s = 0; s < SEG; s++) {
      const ang0 = (s / SEG) * Math.PI
      const ang1 = ((s + 1) / SEG) * Math.PI
      const u0 = u0Clear + ((1 - Math.cos(ang0)) * 0.5) * (u1Clear - u0Clear)
      const u1 = u0Clear + ((1 - Math.cos(ang1)) * 0.5) * (u1Clear - u0Clear)
      const y0 = springY + Math.sin(ang0) * archR
      const y1 = springY + Math.sin(ang1) * archR
      const top0 = a.y + (b.y - a.y) * u0 - 0.65
      const top1 = a.y + (b.y - a.y) * u1 - 0.65
      const pAt = (u: number, y: number, sd: number) => ({
        x: a.x + dx * u + nx * V_HALF_W * sd,
        y,
        z: a.z + dz * u + nz * V_HALF_W * sd,
      })
      RT.quad(pAt(u0, y0, 1), pAt(u1, y1, 1), pAt(u1, top1, 1), pAt(u0, top0, 1), V_STONE)
      RT.quad(pAt(u1, y1, -1), pAt(u0, y0, -1), pAt(u0, top0, -1), pAt(u1, top1, -1), V_STONE)
      RT.quad(pAt(u1, y1, 1), pAt(u0, y0, 1), pAt(u0, y0, -1), pAt(u1, y1, -1), V_DARK)
    }
  }

  const railBedGeo = new THREE.BufferGeometry()
  railBedGeo.setAttribute('position', new THREE.Float32BufferAttribute(RT.p, 3))
  railBedGeo.setAttribute('color', new THREE.Float32BufferAttribute(RT.c, 3))
  railBedGeo.computeVertexNormals()
  const railBedMesh = new THREE.Mesh(railBedGeo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }))
  railBedMesh.castShadow = true
  railBedMesh.receiveShadow = true
  railBedMesh.userData.kind = 'buildings'
  group.add(railBedMesh)

  // Sculpted 4-coach European regional express train (with warm glowing carriage windows at dusk/night!)
  const CT = new Tris()
  const CW = new THREE.Color('#ffffff')
  const CDARK = new THREE.Color('#20242c')
  const CWIN = new THREE.Color('#262c36')
  const CUNDER = new THREE.Color('#4b515a')
  const CROOF = new THREE.Color('#6c727b')
  const CROOF_TOP = new THREE.Color('#7d848e')
  const CSTRIPE = new THREE.Color('#f3f1ea')
  CT.box(0, 0.84, 0, 1, 0, 9.5, 0.32, 1.38, CUNDER)
  CT.box(0, 2.38, 0, 1, 0, 9.8, 1.24, 1.5, CW)
  for (const x of [-9.92, 9.92]) CT.box(x, 2.28, 0, 1, 0, 0.14, 1.05, 1.05, CDARK)
  for (const s of [-1, 1]) {
    const z0 = 1.5 * s, z1 = 1.24 * s, z2 = 0.72 * s
    const a = { x: -9.8, y: 3.62, z: z0 }, b = { x: 9.8, y: 3.62, z: z0 }
    const c = { x: 9.8, y: 3.92, z: z1 }, d = { x: -9.8, y: 3.92, z: z1 }
    const e = { x: 9.6, y: 4.04, z: z2 }, f = { x: -9.6, y: 4.04, z: z2 }
    if (s > 0) {
      CT.quad(a, b, c, d, CROOF)
      CT.quad(d, c, e, f, CROOF_TOP)
    } else {
      CT.quad(b, a, d, c, CROOF)
      CT.quad(c, d, f, e, CROOF_TOP)
    }
  }
  CT.quad({ x: -9.6, y: 4.04, z: -0.72 }, { x: -9.6, y: 4.04, z: 0.72 }, { x: 9.6, y: 4.04, z: 0.72 }, { x: 9.6, y: 4.04, z: -0.72 }, CROOF_TOP)
  CT.box(0, 4.11, 0, 1, 0, 2.6, 0.08, 0.85, CROOF)
  CT.box(0, 2.94, 0, 1, 0, 9.35, 0.43, 1.525, CWIN)
  CT.box(0, 2.34, 0, 1, 0, 9.72, 0.085, 1.52, CSTRIPE)
  CT.box(0, 1.32, 0, 1, 0, 9.72, 0.07, 1.515, CSTRIPE)
  for (const x of [-6.2, 6.2]) {
    CT.box(x, 2.26, 0, 1, 0, 0.72, 1.04, 1.53, CDARK)
    CT.box(x, 2.26, 0, 1, 0, 0.04, 1.05, 1.535, CSTRIPE)
  }
  for (const bx of [-6.5, 6.5]) {
    CT.box(bx, 0.44, 0, 1, 0, 1.55, 0.2, 1.16, CDARK)
    for (const ax of [-0.95, 0.95]) CT.box(bx + ax, 0.34, 0, 1, 0, 0.36, 0.34, 1.06, CUNDER)
  }
  const coachGeo = new THREE.BufferGeometry()
  coachGeo.setAttribute('position', new THREE.Float32BufferAttribute(CT.p, 3))
  coachGeo.setAttribute('color', new THREE.Float32BufferAttribute(CT.c, 3))
  {
    const col = coachGeo.getAttribute('color')
    const winFlag = new Float32Array(col.count)
    for (let i = 0; i < col.count; i++) {
      if (Math.abs(col.getX(i) - CWIN.r) + Math.abs(col.getY(i) - CWIN.g) + Math.abs(col.getZ(i) - CWIN.b) < 0.02) {
        winFlag[i] = 1
      }
    }
    coachGeo.setAttribute('aTrainWin', new THREE.BufferAttribute(winFlag, 1))
  }
  coachGeo.computeVertexNormals()
  const coachMat = tintWhiteOnly(toon({ vertexColors: true }, true))
  {
    const prev = coachMat.onBeforeCompile
    coachMat.onBeforeCompile = (sh, r) => {
      prev.call(coachMat, sh, r)
      sh.uniforms.uEvening = eveningU
      sh.vertexShader =
        'attribute float aTrainWin;\nvarying float vTrainWin;\n' +
        sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n  vTrainWin = aTrainWin;')
      sh.fragmentShader =
        'uniform float uEvening;\nvarying float vTrainWin;\n' +
        sh.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vTrainWin * uEvening * vec3(1.55, 1.15, 0.58);',
        )
    }
    coachMat.customProgramCacheKey = () => 'world-test-train-win'
  }
  const COACHES = 4
  const trainMesh = new THREE.InstancedMesh(coachGeo, coachMat, COACHES)
  const livery = new THREE.Color('#d41b35')
  for (let i = 0; i < COACHES; i++) trainMesh.setColorAt(i, livery)
  trainMesh.frustumCulled = false
  trainMesh.castShadow = true
  trainMesh.userData.kind = 'buildings'
  group.add(trainMesh)

  const railLen = railCurve.getLength()
  const E = new THREE.Euler()
  const PTrain = new THREE.Vector3()
  const TTrain = new THREE.Vector3()
  const SOne = new THREE.Vector3(1, 1, 1)

  return {
    group,
    unlitGroup,
    lamps,
    setSeason: paintTrees,
    update(dt, t, eveningAmt) {
      void dt
      bladeTime.value = t
      eveningU.value = eveningAmt
      lamps.update()
      // Keep the sculpted cast-iron swan-neck streetlamp posts standing along the quay by day AND glowing by night
      lamps.posts.visible = true
      if (lamps.pools) lamps.pools.visible = NIGHT_UNIFORMS.night.value > 0.001 || eveningAmt > 0.05

      // Rotate the headland lighthouse beacon beam smoothly across the evening/night bay
      beamPivot.visible = eveningAmt > 0.02
      beamPivot.rotation.y = t * 0.48

      // Gentle harbour swell bobbing & rolling on the 7 colourful wooden fishing trawlers
      TRAWLER_SPOTS.forEach((b, i) => {
        const ph = i * 1.7 + b.x * 0.03
        const bob = Math.sin(t * 1.35 + ph) * 0.09
        const roll = Math.sin(t * 1.1 + ph * 1.3) * 0.045
        const pitch = Math.cos(t * 1.25 + ph) * 0.028
        E.set(roll, b.yaw, pitch, 'YXZ')
        M4.compose(V3.set(b.x, bob, b.z), Q4.setFromEuler(E), S3.setScalar(b.scale))
        trawlerMesh.setMatrixAt(i, M4)
      })
      trawlerMesh.instanceMatrix.needsUpdate = true

      // Glide the 4-car regional express across the arched stone gorge viaduct (starts crossing the gorge right on load!)
      const headS = ((t * 21 + railLen * 0.44) % (railLen + 200)) - 80
      let drawn = 0
      for (let c = 0; c < COACHES; c++) {
        const u = (headS - c * 20.6) / railLen
        if (u < 0.01 || u > 0.99) continue
        railCurve.getPointAt(u, PTrain)
        railCurve.getTangentAt(u, TTrain)
        const yIdx = Math.min(railPts.length - 1, Math.max(0, Math.round(u * (railPts.length - 1))))
        E.set(0, Math.atan2(-TTrain.z, TTrain.x), 0)
        M4.compose(V3.set(PTrain.x, railPts[yIdx].y + 0.14, PTrain.z), Q4.setFromEuler(E), SOne)
        trainMesh.setMatrixAt(drawn++, M4)
      }
      trainMesh.count = drawn
      trainMesh.instanceMatrix.needsUpdate = true
    },
    dispose() {
      for (const mesh of lifeMeshes) mesh.geometry.dispose()
      lifeMat.dispose()
      bldGeo.dispose()
      ;(bldMesh.material as THREE.Material).dispose()
      extrasOut.props?.dispose()
      extrasOut.cables?.dispose()
      bladeGeo?.dispose()
      bladeMat?.dispose()
      turbineBlades?.dispose()
      trawlerGeo.dispose()
      trawlerMat.dispose()
      trawlerMesh.dispose()
      rockGeo.dispose()
      ;(rockMesh.material as THREE.Material).dispose()
      railBedGeo.dispose()
      coachGeo.dispose()
      coachMat.dispose()
      trainMesh.dispose()
      for (const tm of treeMeshes) tm.mesh.geometry.dispose()
      treeMats.dispose()
      lamps.dispose()
    },
  }
}

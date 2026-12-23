import type * as THREE from 'three'

/** Route sample compatible with RidePlanner ElevationPoint / Terrae RoutePoint */
export interface AtelierRoutePoint {
  distance: number
  elevation: number
  lat: number
  lng: number
}

/** Local metric tangent projection */
export interface AtelierProjection {
  lng0: number
  lat0: number
  kx: number
  ky: number
  toLocal(lng: number, lat: number): [number, number]
  toLngLat(x: number, z: number): [number, number]
}

/** Smooth polyline route track */
export interface AtelierTrack {
  n: number
  s: Float64Array
  x: Float64Array
  z: Float64Array
  y: Float64Array
  baseAlt: number
  total: number
  truncated: boolean
  routeTotal: number
}

/** Minimap polyline geometry */
export interface AtelierMapLines {
  major: Array<Array<[number, number]>>
  minor: Array<Array<[number, number]>>
  rivers: Array<Array<[number, number]>>
  lakes: Array<Array<[number, number]>>
}

export interface AtelierTown {
  atM: number
  name: string
}

export interface AtelierMarinaPontoon {
  x0: number
  z0: number
  x1: number
  z1: number
  slips: number
}

export interface AtelierMarina {
  id: string
  centerX: number
  centerZ: number
  basinRadius: number
  entranceAngle: number
  breakwaterPts: Array<[number, number]>
  pontoons: AtelierMarinaPontoon[]
  beaconX: number
  beaconZ: number
}

export interface AtelierVillage {
  id: string
  name: string
  centerX: number
  centerZ: number
  radius: number
  churchAt?: [number, number]
  lighthouseAt?: [number, number]
  waterfrontArc?: { x0: number; z0: number; x1: number; z1: number }
}

export type AtelierWorldId =
  | 'costa-brava-ghibli'
  | 'montserrat-ghibli'
  | 'cingles-berti-ghibli'
  | 'vallter-ghibli'
  | 'rocacorba-ghibli'
  | 'baume-chateau-chalon-ghibli'
  | 'lac-vouglans-ghibli'
  | 'arbois-poligny-ghibli'
  | 'col-faucille-ghibli'
  | 'grand-colombier-ghibli'
  | 'tdf-01-mont-saint-michel'
  | 'tdf-02-etretat-cliffs'
  | 'tdf-03-paris-roubaix-pave'
  | 'tdf-04-chambord-loire'
  | 'tdf-05-bretagne-mur'
  | 'tdf-06-champagne-reims'
  | 'tdf-07-puy-de-dome'
  | 'tdf-08-rocamadour-dordogne'
  | 'tdf-09-col-du-tourmalet'
  | 'tdf-10-cirque-gavarnie'
  | 'tdf-11-carcassonne-corbieres'
  | 'tdf-12-millau-gorges-tarn'
  | 'tdf-13-valensole-verdon'
  | 'tdf-14-mont-ventoux'
  | 'tdf-15-cassis-calanques'
  | 'tdf-16-alpe-dhuez'
  | 'tdf-17-col-du-galibier'
  | 'tdf-18-lac-annecy-semnoz'
  | 'tdf-19-alsace-vosges'
  | 'tdf-20-beaune-burgundy-itt'
  | 'tdf-21-paris-champs-elysees'
  | 'dream-01-solaria-sky-islands'
  | 'dream-02-sakura-caldera'
  | 'dream-03-aurelia-canyon'
  | 'icon-01-fuji-sakura-bay'
  | 'icon-02-cappadocia-balloons'
  | 'icon-03-amalfi-positano'
  | 'icon-04-dolomites-autumn'
  | 'icon-05-santorini-oia'
  | 'gold-val-doro'

export type AtelierRegionStyle =
  | 'costa-brava'
  | 'catalan-limestone'
  | 'catalan-pyrenees'
  | 'catalan-volcanic'
  | 'jura-recullee'
  | 'jura-lake'
  | 'jura-vineyard'
  | 'jura-ridge'
  | 'normandy-coast'
  | 'flanders-pave'
  | 'loire-chateau'
  | 'bretagne-granite'
  | 'champagne-vineyard'
  | 'auvergne-volcano'
  | 'dordogne-cliff'
  | 'pyrenees-hc'
  | 'languedoc-citadel'
  | 'tarn-viaduct'
  | 'provence-lavender'
  | 'ventoux-chalk'
  | 'calanques-sea'
  | 'alps-hc'
  | 'annecy-lake'
  | 'alsace-wine'
  | 'burgundy-gold'
  | 'paris-boulevard'

export type AtelierWaterStyle = 'sea' | 'river' | 'lake'

export type AtelierBiomeMode =
  | 'default'
  | 'lavender'
  | 'golden-plains'
  | 'chalk-cliffs'
  | 'volcanic'
  | 'paris-boulevard'
  | 'fuji-volcano'
  | 'cappadocia-tuff'
  | 'santorini-caldera'
  | 'dolomites-limestone'
  | 'amalfi-limestone'
  /** Cingles de Bertí: dry holm-oak plateau over stacked pale limestone cliff bands */
  | 'catalan-cingles'
  /** Rocacorba: humid oak and chestnut forest over dark conglomerate */
  | 'catalan-forest'
  /** Vallter: alpine pasture, granite scree and snow patches */
  | 'pyrenees-alpine'

export type AtelierRoadStyle = 'asphalt' | 'cobble' | 'boulevard'

export interface AtelierCliffFormationSpec {
  x: number
  z: number
  rx: number
  rz: number
  botY: number
  topY: number
  yaw: number
  leanX: number
  leanZ: number
  kind: 'fortress' | 'gorra' | 'agulla' | 'thumb' | 'cliff-wall' | 'dolomite-spire'
  phase: number
  ribFreq: number
  steps: number
  tintHex: string
}

export interface AtelierWaterfallSpec {
  topX: number
  topY: number
  topZ: number
  botX: number
  botY: number
  botZ: number
  width: number
  tintHex?: string
}

export interface AtelierLandmarkSpec {
  kind:
    | 'chapel'
    | 'tower'
    | 'sanctuary'
    | 'chalet-refuge'
    | 'dam-crest'
    | 'bell-gable'
    | 'ski-lodge'
    | 'abbey'
    | 'boathouse'
    | 'mont-saint-michel'
    | 'chalk-arch'
    | 'windmill'
    | 'chateau'
    | 'observatory'
    | 'citadel'
    | 'cable-viaduct'
    | 'eiffel-tower'
    | 'arc-triomphe'
    | 'cathedral'
    | 'floating-island'
    | 'torii-gate'
    | 'pagoda'
    | 'aegean-dome'
    | 'fairy-chimney'
    | 'positano-dome'
    | 'radio-mast'
    | 'ski-lift'
  x: number
  z: number
  yaw: number
  scale?: number
  yOffset?: number
  wallHex?: string
  roofHex?: string
  label?: string
}

export interface AtelierVillageSpec {
  id: string
  name: string
  sStart: number
  sEnd: number
  side: -1 | 1 | 0
  hasPlaza?: boolean
  churchAtSide?: -1 | 1
  density?: 'hamlet' | 'town'
  mountainStyle?: boolean
}

export interface AtelierMasiaSpec {
  x: number
  z: number
  yaw: number
  w: number
  h: number
  d: number
  wallHex: string
  roofHex: string
  pergola?: boolean
}

export interface AtelierTerraceWallSpec {
  x0: number
  z0: number
  x1: number
  z1: number
  height: number
}

export interface AtelierForestZone {
  oakRatio: number
  cypressRatio: number
  pineRatio: number
  valleyClusterTarget?: number
  clearRadiusM?: number
  palette?: 'default' | 'sakura' | 'autumn-gold' | 'holm-oak' | 'chestnut' | 'alpine-pine'
}

export interface AtelierLightOverride {
  sunAzDeg?: number
  sunElDeg?: number
  sunColor?: string
  sunIntensity?: number
  hemiSky?: string
  hemiGround?: string
  hemiIntensity?: number
  shadowTint?: string
  bounceTint?: string
  fogColor?: string
  skyTop?: string
  skyMid?: string
  skyBot?: string
}

export interface AtelierAxisSegment {
  end: number
  step: number
}

export interface AtelierGridBounds {
  xMin: number
  xSegs: AtelierAxisSegment[]
  zMin: number
  zSegs: AtelierAxisSegment[]
}

export interface AtelierBridgeSpan {
  sStart: number
  sEnd: number
  pierCount: number
}

export interface AtelierSpireCluster {
  cx: number
  cz: number
  baseY: number
  radius: number
  count: number
  maxHeight: number
  seed: number
  heroNeedle?: boolean
}

export interface AtelierHeroCamera {
  camOffset: [number, number, number]
  lookAt: [number, number, number]
  fadeDistM: number
}

export interface AtelierRoadQuery {
  s: number
  dist: number
  roadY: number
  /** Signed lateral distance from road centreline (+ = seaward / right of travel, - = landward / uphill) */
  signedSide: number
}

/** Complete analytical & landmark world definition for an Atelier scenic ride */
export interface AtelierWorldData {
  id: AtelierWorldId | string
  worldKind?: 'coastal' | 'mountain'
  regionStyle?: AtelierRegionStyle
  biomeMode?: AtelierBiomeMode
  roadStyle?: AtelierRoadStyle
  festiveBanners?: boolean
  waterStyle?: AtelierWaterStyle
  waterSurfaceY?: number
  snowLineY?: number
  lightOverride?: AtelierLightOverride
  cliffFormations?: AtelierCliffFormationSpec[]
  waterfalls?: AtelierWaterfallSpec[]
  signatureLandmarks?: AtelierLandmarkSpec[]
  villageSpecs?: AtelierVillageSpec[]
  masiaSpecs?: AtelierMasiaSpec[]
  terraceWallSpecs?: AtelierTerraceWallSpec[]
  forestZone?: AtelierForestZone
  originLng: number
  originLat: number
  proj: AtelierProjection
  track: AtelierTrack
  finishFrames?: { s: number; x: number; y: number; z: number; tx: number; tz: number; rx: number; rz: number }[]
  points: AtelierRoutePoint[]
  towns: AtelierTown[]
  marinas: AtelierMarina[]
  villages: AtelierVillage[]
  minimapLines: AtelierMapLines
  terrainBounds?: AtelierGridBounds
  waterBounds?: AtelierGridBounds
  bridgeSpans?: AtelierBridgeSpan[]
  heroCamera?: AtelierHeroCamera
  spireClusters?: AtelierSpireCluster[]
  monasteryAt?: { x: number; z: number; yaw: number }
  chapelAt?: { x: number; z: number; yaw: number }
  viaduct?: { pts: Array<[number, number, number]> }
  aeri?: { pts: Array<[number, number, number]> }
  birdCenters?: Array<[number, number, number]>
  moteStyle?: 'default' | 'sakura' | 'lanterns'
  skyBalloons?: Array<{
    x: number
    y: number
    z: number
    scale: number
    primaryHex: string
    stripeHex: string
    driftR?: number
    speed?: number
    phase?: number
  }>
  skyAirships?: Array<{
    cx: number
    cy: number
    cz: number
    rx: number
    rz: number
    scale: number
    speed: number
    phase: number
    hullHex: string
    finHex: string
  }>
  spinningWindmills?: Array<{
    x: number
    y?: number
    z: number
    yaw: number
    scale?: number
    speed?: number
  }>
  customSailBoats?: Array<{
    cx: number
    cz: number
    rx: number
    rz: number
    ang: number
    speed: number
    colorHex: string
    fishing?: boolean
  }>
  nearestRoad(x: number, z: number): AtelierRoadQuery
  groundHeight(x: number, z: number): number
  waterDepth(x: number, z: number): number
  nearestRoadDist(x: number, z: number): number
  shoreDist(x: number, z: number): number
  coastZ(x: number): number
}

/** Painterly lighting rig matching time-of-day & season without muddy shadows */
export interface AtelierLightSpec {
  sunElDeg: number
  sunAzDeg: number
  sunColor: string
  sunIntensity: number
  hemiSky: string
  hemiGround: string
  hemiIntensity: number
  shadowTint: string
  bounceTint: string
  fogColor: string
  skyTop: string
  skyMid: string
  skyBot: string
}

export type AtelierSeason = 'spring' | 'summer' | 'autumn' | 'winter'

export type AtelierStyleMode = 'ghibli' | 'diorama'

/** What the sky does to the scenic world (from the rider's weather pick or the live weather) */
export interface AtelierWeatherSpec {
  /** 0 sunny .. 1 fully overcast flat grey light */
  overcast: number
  /** Exponential ground fog density per metre (0 = clear air, ~0.006 = thick fog) */
  fogDensity: number
  /** 0 dry .. 1 soaked, sky-mirroring road */
  wet: number
}

export interface AtelierSceneStats {
  trees: number
  houses: number
  boats: number
  grassTufts: number
  streets: number
  villagers: number
}

export interface AtelierSceneHandle {
  insideBuilding?(x: number, z: number, pad: number): boolean
  scene: THREE.Scene
  sun: THREE.DirectionalLight
  hemi: THREE.HemisphereLight
  update(dt: number, elapsed: number, camPos: THREE.Vector3, sunDir: THREE.Vector3, shadowTarget: THREE.Vector3, shadowReach: number): void
  setLight(spec: AtelierLightSpec): void
  setSeason(season: AtelierSeason): void
  setWeather(weather: AtelierWeatherSpec): void
  setStyleMode(mode: AtelierStyleMode): void
  setWind(toX: number, toZ: number, strength: number): void
  setSize(width: number, height: number, dpr: number): void
  setBloomEnabled(on: boolean): void
  render(camera: THREE.PerspectiveCamera): void
  stats(): AtelierSceneStats
  dispose(): void
}

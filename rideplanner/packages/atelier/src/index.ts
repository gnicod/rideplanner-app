import { buildCostaBravaData } from './worlds/costa-brava-layout'
import { buildMontserratData } from './worlds/montserrat-layout'
import { buildCinglesBertiData, buildRocacorbaData, buildVallterData } from './worlds/catalunya-worlds'
import {
  buildArboisPolignyData,
  buildBaumeChateauChalonData,
  buildColFaucilleData,
  buildGrandColombierData,
  buildLacVouglansData,
} from './worlds/jura-worlds'
import {
  buildTdfBretagneMurData,
  buildTdfChambordLoireData,
  buildTdfChampagneReimsData,
  buildTdfEtretatCliffsData,
  buildTdfMontSaintMichelData,
  buildTdfParisRoubaixData,
  buildTdfPuyDeDomeData,
} from './worlds/tdf-week1-worlds'
import {
  buildTdfCarcassonneData,
  buildTdfGavarnieData,
  buildTdfMillauTarnData,
  buildTdfMontVentouxData,
  buildTdfRocamadourData,
  buildTdfTourmaletData,
  buildTdfValensoleVerdonData,
} from './worlds/tdf-week2-worlds'
import {
  buildTdfAlpeDhuezData,
  buildTdfAlsaceVosgesData,
  buildTdfBeauneBurgundyData,
  buildTdfCassisCalanquesData,
  buildTdfGalibierData,
  buildTdfLacAnnecyData,
  buildTdfParisChampsElyseesData,
} from './worlds/tdf-week3-worlds'
import {
  buildDreamAureliaCanyonData,
  buildDreamSakuraCalderaData,
  buildDreamSolariaSkyIslandsData,
} from './worlds/dream-worlds'
import {
  buildIconAmalfiPositanoData,
  buildIconCappadociaBalloonsData,
  buildIconDolomitesAutumnData,
  buildIconFujiSakuraBayData,
  buildIconSantoriniOiaData,
} from './worlds/world-icon-worlds'
import { buildGoldValDoroData } from './gold/create-gold-scene'
import type { AtelierWorldData, AtelierWorldId } from './types'

export * from './types'
export { buildCostaBravaData } from './worlds/costa-brava-layout'
export { buildMontserratData } from './worlds/montserrat-layout'
export { buildCinglesBertiData, buildRocacorbaData, buildVallterData } from './worlds/catalunya-worlds'
export {
  buildArboisPolignyData,
  buildBaumeChateauChalonData,
  buildColFaucilleData,
  buildGrandColombierData,
  buildLacVouglansData,
} from './worlds/jura-worlds'
export {
  buildTdfBretagneMurData,
  buildTdfChambordLoireData,
  buildTdfChampagneReimsData,
  buildTdfEtretatCliffsData,
  buildTdfMontSaintMichelData,
  buildTdfParisRoubaixData,
  buildTdfPuyDeDomeData,
} from './worlds/tdf-week1-worlds'
export {
  buildTdfCarcassonneData,
  buildTdfGavarnieData,
  buildTdfMillauTarnData,
  buildTdfMontVentouxData,
  buildTdfRocamadourData,
  buildTdfTourmaletData,
  buildTdfValensoleVerdonData,
} from './worlds/tdf-week2-worlds'
export {
  buildTdfAlpeDhuezData,
  buildTdfAlsaceVosgesData,
  buildTdfBeauneBurgundyData,
  buildTdfCassisCalanquesData,
  buildTdfGalibierData,
  buildTdfLacAnnecyData,
  buildTdfParisChampsElyseesData,
} from './worlds/tdf-week3-worlds'
export {
  buildDreamAureliaCanyonData,
  buildDreamSakuraCalderaData,
  buildDreamSolariaSkyIslandsData,
} from './worlds/dream-worlds'
export {
  buildIconAmalfiPositanoData,
  buildIconCappadociaBalloonsData,
  buildIconDolomitesAutumnData,
  buildIconFujiSakuraBayData,
  buildIconSantoriniOiaData,
} from './worlds/world-icon-worlds'
export { buildCostaBravaVillagePlan, type VillagePlan } from './builders/village-layout'
export { buildMontserratVillagePlan } from './builders/montserrat-village-layout'
export { buildScenicVillagePlan } from './builders/scenic-village-layout'
export {
  createAtelierScene,
  createAtelierCostaBravaScene,
  DEFAULT_ATELIER_LIGHT,
  DEFAULT_MONTSERRAT_LIGHT,
} from './engine/create-atelier-scene'
export { buildGoldValDoroData, createGoldScene } from './gold/create-gold-scene'
export {
  atelierSeasonValues,
  clampAtelierWeather,
  CLEAR_ATELIER_WEATHER,
  type AtelierSeasonValues,
} from './engine/season-weather'
export { createPaintedAtlas, type PaintedAtlas } from './textures/painted-atlas'
export { AtelierPostPipeline } from './post/atelier-post'
export { createAtelierSharedUniforms, type AtelierSharedUniforms } from './shaders/atelier-common'
export { makeTerrainMaterial } from './shaders/terrain-shader'
export {
  makeCanopyMaterial,
  makeGhibliPuffMaterial,
  makeDioramaClayMaterial,
  makeBarkMaterial,
  makeGrassTuftMaterial,
} from './shaders/foliage-shader'
export {
  makeStuccoMaterial,
  makeRoofTileMaterial,
  makeStoneWallMaterial,
  makeCliffRockMaterial,
  makeRoadMaterial,
  makePaintedSolidMaterial,
} from './shaders/architecture-shader'
export { makeWaterMaterial } from './shaders/water-shader'

export function buildAtelierWorldData(worldId: AtelierWorldId | string): AtelierWorldData {
  switch (worldId) {
    case 'montserrat-ghibli':
      return buildMontserratData()
    case 'cingles-berti-ghibli':
      return buildCinglesBertiData()
    case 'vallter-ghibli':
      return buildVallterData()
    case 'rocacorba-ghibli':
      return buildRocacorbaData()
    case 'baume-chateau-chalon-ghibli':
      return buildBaumeChateauChalonData()
    case 'lac-vouglans-ghibli':
      return buildLacVouglansData()
    case 'arbois-poligny-ghibli':
      return buildArboisPolignyData()
    case 'col-faucille-ghibli':
      return buildColFaucilleData()
    case 'grand-colombier-ghibli':
      return buildGrandColombierData()
    case 'tdf-01-mont-saint-michel':
      return buildTdfMontSaintMichelData()
    case 'tdf-02-etretat-cliffs':
      return buildTdfEtretatCliffsData()
    case 'tdf-03-paris-roubaix-pave':
      return buildTdfParisRoubaixData()
    case 'tdf-04-chambord-loire':
      return buildTdfChambordLoireData()
    case 'tdf-05-bretagne-mur':
      return buildTdfBretagneMurData()
    case 'tdf-06-champagne-reims':
      return buildTdfChampagneReimsData()
    case 'tdf-07-puy-de-dome':
      return buildTdfPuyDeDomeData()
    case 'tdf-08-rocamadour-dordogne':
      return buildTdfRocamadourData()
    case 'tdf-09-col-du-tourmalet':
      return buildTdfTourmaletData()
    case 'tdf-10-cirque-gavarnie':
      return buildTdfGavarnieData()
    case 'tdf-11-carcassonne-corbieres':
      return buildTdfCarcassonneData()
    case 'tdf-12-millau-gorges-tarn':
      return buildTdfMillauTarnData()
    case 'tdf-13-valensole-verdon':
      return buildTdfValensoleVerdonData()
    case 'tdf-14-mont-ventoux':
      return buildTdfMontVentouxData()
    case 'tdf-15-cassis-calanques':
      return buildTdfCassisCalanquesData()
    case 'tdf-16-alpe-dhuez':
      return buildTdfAlpeDhuezData()
    case 'tdf-17-col-du-galibier':
      return buildTdfGalibierData()
    case 'tdf-18-lac-annecy-semnoz':
      return buildTdfLacAnnecyData()
    case 'tdf-19-alsace-vosges':
      return buildTdfAlsaceVosgesData()
    case 'tdf-20-beaune-burgundy-itt':
      return buildTdfBeauneBurgundyData()
    case 'tdf-21-paris-champs-elysees':
      return buildTdfParisChampsElyseesData()
    case 'dream-01-solaria-sky-islands':
      return buildDreamSolariaSkyIslandsData()
    case 'dream-02-sakura-caldera':
      return buildDreamSakuraCalderaData()
    case 'dream-03-aurelia-canyon':
      return buildDreamAureliaCanyonData()
    case 'icon-01-fuji-sakura-bay':
      return buildIconFujiSakuraBayData()
    case 'icon-02-cappadocia-balloons':
      return buildIconCappadociaBalloonsData()
    case 'icon-03-amalfi-positano':
      return buildIconAmalfiPositanoData()
    case 'icon-04-dolomites-autumn':
      return buildIconDolomitesAutumnData()
    case 'icon-05-santorini-oia':
      return buildIconSantoriniOiaData()
    case 'gold-val-doro':
      return buildGoldValDoroData()
    default:
      return buildCostaBravaData()
  }
}

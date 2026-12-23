import * as THREE from 'three'
import type { PaintedAtlas } from '../textures/painted-atlas'
import type { AtelierBiomeMode } from '../types'
import {
  ATELIER_FRAG_HEAD,
  ATELIER_VERT_HEAD,
  ATELIER_WORLD_XFORM,
  mergeAtelierUniforms,
  type AtelierSharedUniforms,
} from './atelier-common'

export function makeTerrainMaterial(
  atlas: PaintedAtlas,
  shared: AtelierSharedUniforms,
  mountainMode = false,
  snowLineY = 0,
  waterSurfaceY = 0,
  isLake = false,
  biomeMode: AtelierBiomeMode = 'default',
  isSea = !mountainMode,
): THREE.ShaderMaterial {
  const biomeCode =
    biomeMode === 'lavender'
      ? 1.0
      : biomeMode === 'golden-plains'
        ? 2.0
        : biomeMode === 'chalk-cliffs'
          ? 3.0
          : biomeMode === 'volcanic'
            ? 4.0
            : biomeMode === 'paris-boulevard'
              ? 5.0
              : biomeMode === 'fuji-volcano'
                ? 6.0
                : biomeMode === 'cappadocia-tuff'
                  ? 7.0
                  : biomeMode === 'santorini-caldera'
                    ? 8.0
                    : biomeMode === 'dolomites-limestone'
                      ? 9.0
                      : biomeMode === 'amalfi-limestone'
                        ? 10.0
                        : biomeMode === 'catalan-cingles'
                          ? 11.0
                          : biomeMode === 'catalan-forest'
                            ? 12.0
                            : biomeMode === 'pyrenees-alpine'
                              ? 13.0
                              : 0.0
  return new THREE.ShaderMaterial({
    lights: true,
    uniforms: mergeAtelierUniforms(shared, {
      tGrass: { value: mountainMode ? atlas.montserratGroundTex : atlas.grassTex },
      tGrassNrm: { value: mountainMode ? atlas.montserratGroundNrm : atlas.grassNrm },
      tCliff: { value: mountainMode ? atlas.montserratCliffTex : atlas.cliffTex },
      tCliffNrm: { value: mountainMode ? atlas.montserratCliffNrm : atlas.cliffNrm },
      tStone: { value: atlas.stoneWallTex },
      uMountainMode: { value: mountainMode ? 1.0 : 0.0 },
      uSnowLineY: { value: snowLineY },
      uWaterSurfaceY: { value: waterSurfaceY },
      uIsLake: { value: isLake ? 1.0 : 0.0 },
      uIsSea: { value: isSea ? 1.0 : 0.0 },
      uBiomeMode: { value: biomeCode },
    }),
    vertexShader: /* glsl */ `
${ATELIER_VERT_HEAD}

attribute float aUrban;
attribute vec2 aTerrainShade;

varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying float vUrban;
varying vec2 vTerrainShade;

void main() {
  vUrban = aUrban;
  vTerrainShade = aTerrainShade;
  vec3 localPos = position;
  vec3 localNorm = normal;
  ${ATELIER_WORLD_XFORM}
  vWorldPos = worldPosition.xyz;
  vWorldNorm = worldNormal;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`,
    fragmentShader: /* glsl */ `
${ATELIER_FRAG_HEAD}

uniform sampler2D tGrass;
uniform sampler2D tGrassNrm;
uniform sampler2D tCliff;
uniform sampler2D tCliffNrm;
uniform sampler2D tStone;
uniform float uMountainMode;
uniform float uSnowLineY;
uniform float uWaterSurfaceY;
uniform float uIsLake;
uniform float uIsSea;
uniform float uBiomeMode;

varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying float vUrban;
varying vec2 vTerrainShade;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void sampleCliffTriplanar(vec3 p, vec3 n, out vec3 colOut, out vec3 nrmOut) {
  vec3 blend = pow(abs(n), vec3(3.0));
  blend /= max(0.001, blend.x + blend.y + blend.z);
  vec2 ux = p.zy * vec2(0.036, 0.052);
  vec2 uy = p.xz * 0.044;
  vec2 uz = p.xy * vec2(0.036, 0.052);
  colOut = texture2D(tCliff, ux).rgb * blend.x + texture2D(tCliff, uy).rgb * blend.y + texture2D(tCliff, uz).rgb * blend.z;
  nrmOut = texture2D(tCliffNrm, ux).rgb * blend.x + texture2D(tCliffNrm, uy).rgb * blend.y + texture2D(tCliffNrm, uz).rgb * blend.z;
  if (uMountainMode > 0.5) {
    vec2 uxM = p.zy * vec2(0.011, 0.014);
    vec2 uyM = p.xz * 0.012;
    vec2 uzM = p.xy * vec2(0.011, 0.014);
    vec3 macCol = texture2D(tCliff, uxM).rgb * blend.x + texture2D(tCliff, uyM).rgb * blend.y + texture2D(tCliff, uzM).rgb * blend.z;
    vec3 macNrm = texture2D(tCliffNrm, uxM).rgb * blend.x + texture2D(tCliffNrm, uyM).rgb * blend.y + texture2D(tCliffNrm, uzM).rgb * blend.z;
    colOut = mix(macCol, colOut, 0.45);
    nrmOut = mix(macNrm, nrmOut, 0.52);
  }
}

void main() {
  vec3 baseN = normalize(vWorldNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float sunVis = sampleSunVisibility();

  // Dual-rotated, domain-warped grass sampling (eliminates diagonal mower stripes across steep Cingles/Jura slopes!)
  float camDist = length(vWorldPos - cameraPosition);
  float meadowPatch = vNoise(vWorldPos.xz * 0.022);
  vec2 gUv = vWorldPos.xz * (uMountainMode > 0.5 ? 0.072 : 0.058);
  vec2 gRotUv = (mat2(0.45, -0.89, 0.89, 0.45) * vWorldPos.xz) * 0.038 + vec2(meadowPatch * 0.35);
  vec3 grassNearA = texture2D(tGrass, gUv).rgb;
  vec3 grassNearB = texture2D(tGrass, gRotUv).rgb;
  vec3 grassNear = uMountainMode > 0.5 ? mix(grassNearA, grassNearB, smoothstep(0.20, 0.80, meadowPatch)) : grassNearA;
  vec3 grassFar = texture2D(tGrass, vWorldPos.xz * (uMountainMode > 0.5 ? 0.008 : 0.012) + vec2(0.31, 0.17)).rgb;
  vec3 grassMapN = texture2D(tGrassNrm, gUv).rgb;
  float forestPatch = smoothstep(0.36, 0.72, vNoise(vWorldPos.xz * 0.014 + vec2(2.7, -1.9)));
  float farFade = uMountainMode > 0.5 ? smoothstep(16.0, 120.0, camDist) * (uDiorama < 0.5 ? 0.78 : 0.42) : 0.36;
  vec3 grassCol = mix(grassNear, grassFar, farFade);

  if (uMountainMode > 0.5) {
    // Rich painted Kazuo Oga spring meadow emerald-chartreuse & woodland teal-moss (eliminates muddy khaki noise)
    float warmSunPatch = smoothstep(0.24, 0.74, meadowPatch);
    float oakShadowBand = smoothstep(14.0, 68.0, vWorldPos.y) * (1.0 - smoothstep(540.0, 700.0, vWorldPos.y));
    float groveWave = 0.5 + 0.5 * sin(vWorldPos.x * 0.0036 + sin(vWorldPos.z * 0.0029) * 1.4);
    float ridgeSun = 0.5 + 0.5 * cos(vWorldPos.z * 0.0042 - vWorldPos.x * 0.0024);
    if (uDiorama < 0.5) {
      vec3 springChart = grassCol * vec3(0.96, 1.18, 0.70);
      vec3 viridianDeep = grassCol * vec3(0.56, 0.88, 0.74);
      grassCol = mix(viridianDeep, springChart, warmSunPatch * 0.68 + (1.0 - forestPatch) * 0.16);
      vec3 groundWaveTint = mix(vec3(0.72, 0.92, 0.88), vec3(1.08, 1.06, 0.84), smoothstep(0.22, 0.76, groveWave * 0.6 + ridgeSun * 0.4));
      grassCol *= groundWaveTint;
      grassCol *= mix(1.0, 0.92, oakShadowBand * forestPatch);

      // Gentle painted valley meadow strips & sunlit dirt tracks (skipped on stylized biome worlds so fields stay crisp)
      if (uBiomeMode < 0.5) {
        float valleyFlat = (1.0 - smoothstep(32.0, 56.0, vWorldPos.y)) * smoothstep(8.0, 18.0, vWorldPos.y) * smoothstep(0.86, 0.95, baseN.y);
        float vineRows = smoothstep(0.25, 0.82, 0.5 + 0.5 * sin(vWorldPos.x * 0.34 + vWorldPos.z * 0.16 + vNoise(vWorldPos.xz * 0.03) * 1.4));
        float fieldPatch = smoothstep(0.34, 0.74, meadowPatch);
        float dirtPath = smoothstep(0.92, 0.985, 1.0 - abs(vNoise(vWorldPos.xz * 0.014 + vec2(1.4, -2.2)) - 0.5) * 4.0);
        vec3 valleyPlotCol = mix(vec3(0.82, 0.96, 0.72), vec3(1.12, 1.12, 0.82), vineRows);
        grassCol = mix(grassCol, grassCol * valleyPlotCol, valleyFlat * fieldPatch * 0.42);
        grassCol = mix(grassCol, vec3(0.74, 0.68, 0.52), valleyFlat * dirtPath * 0.38);
      }

      // Luminous teal-emerald under-canopy forest floor
      float topTreeY = uSnowLineY > 10.0 ? max(680.0, uSnowLineY - 120.0) : 560.0;
      float forestFloor = smoothstep(22.0, 65.0, vWorldPos.y) * (1.0 - smoothstep(topTreeY, topTreeY + 120.0, vWorldPos.y)) * smoothstep(0.96, 0.78, baseN.y);
      float canopyShade = smoothstep(0.24, 0.74, vNoise(vWorldPos.xz * 0.045));
      vec3 underWood = grassCol * mix(vec3(0.42, 0.66, 0.58), vec3(0.72, 0.92, 0.60), canopyShade * 0.68);
      grassCol = mix(grassCol, underWood, forestFloor * 0.78);
    } else {
      vec3 oliveLift = grassCol * vec3(1.06, 1.04, 0.90);
      vec3 mossDeep = grassCol * vec3(0.74, 0.86, 0.80);
      grassCol = mix(mossDeep, oliveLift, warmSunPatch * 0.66 + (1.0 - forestPatch) * 0.16);
      vec3 groundWaveTint = mix(vec3(0.74, 0.89, 0.85), vec3(1.06, 1.02, 0.84), smoothstep(0.24, 0.76, groveWave * 0.6 + ridgeSun * 0.4));
      grassCol *= groundWaveTint;
      grassCol *= mix(1.0, 0.90, oakShadowBand * forestPatch);

      float valleyFlat = (1.0 - smoothstep(32.0, 56.0, vWorldPos.y)) * smoothstep(8.0, 18.0, vWorldPos.y) * smoothstep(0.86, 0.95, baseN.y);
      float fieldPatch = smoothstep(0.28, 0.76, meadowPatch);
      float dirtPath = smoothstep(0.88, 0.96, 1.0 - abs(vNoise(vWorldPos.xz * 0.018 + vec2(1.4, -2.2)) - 0.5) * 4.0);
      vec3 valleyPlotCol = mix(vec3(0.84, 0.92, 0.74), vec3(1.06, 1.04, 0.86), fieldPatch);
      grassCol = mix(grassCol, grassCol * valleyPlotCol, valleyFlat * 0.42);
      grassCol = mix(grassCol, vec3(0.66, 0.58, 0.42), valleyFlat * dirtPath * 0.48);

      float topTreeY = uSnowLineY > 10.0 ? max(680.0, uSnowLineY - 120.0) : 560.0;
      float forestFloor = smoothstep(22.0, 65.0, vWorldPos.y) * (1.0 - smoothstep(topTreeY, topTreeY + 120.0, vWorldPos.y)) * smoothstep(0.96, 0.78, baseN.y);
      float canopyShade = smoothstep(0.26, 0.74, vNoise(vWorldPos.xz * 0.045));
      vec3 underWood = grassCol * mix(vec3(0.42, 0.56, 0.48), vec3(0.68, 0.80, 0.56), canopyShade * 0.65);
      grassCol = mix(grassCol, underWood, forestFloor * 0.82);
    }
  } else {
    if (uDiorama < 0.5) {
      // Luminous Ghibli spring meadow chartreuse-emerald + terraced hillside greens across distant coastal bays!
      float coastHillWave = 0.5 + 0.5 * sin(vWorldPos.x * 0.004 + vWorldPos.z * 0.003);
      vec3 coastalShadeGreen = grassCol * vec3(0.62, 0.90, 0.74);
      vec3 coastalSunChart = grassCol * vec3(0.94, 1.18, 0.72);
      grassCol = mix(coastalShadeGreen, coastalSunChart, smoothstep(0.26, 0.74, meadowPatch * 0.65 + coastHillWave * 0.35));
      vec3 deepForest = vec3(0.16, 0.42, 0.32);
      float hillWooded = smoothstep(20.0, 58.0, vWorldPos.y) * (0.35 + 0.65 * forestPatch);
      grassCol = mix(grassCol, deepForest, hillWooded * 0.58);
    } else {
      grassCol = mix(grassCol * vec3(0.86, 0.93, 0.89), grassCol * vec3(1.10, 1.07, 0.92), smoothstep(0.35, 0.72, meadowPatch));
      vec3 deepForest = vec3(0.20, 0.39, 0.34);
      float hillWooded = smoothstep(26.0, 62.0, vWorldPos.y) * forestPatch;
      grassCol = mix(grassCol, deepForest, hillWooded * 0.56);
    }
  }

  // Stratified warm honey-ochre limestone cliff on steep slopes & rocky headlands
  vec3 cliffCol;
  vec3 cliffMapN;
  sampleCliffTriplanar(vWorldPos, baseN, cliffCol, cliffMapN);
  float montSlopeThresh = smoothstep(0.78, 0.44, baseN.y) * smoothstep(90.0, 260.0, vWorldPos.y);
  float cliffMask = uMountainMode > 0.5 ? montSlopeThresh : smoothstep(0.82, 0.58, baseN.y);
  vec3 lavNormOff = vec3(0.0);
  if (uBiomeMode > 0.5) {
    // Biome Mode 1: Authentic Provençal Valensole alternating lavender, golden wheat & ochre soil parcels (no pink plateau wash!)
    if (uBiomeMode < 1.5) {
      vec2 pCell = mat2(0.84, -0.54, 0.54, 0.84) * vWorldPos.xz * 0.0044 + vec2(vNoise(vWorldPos.xz * 0.0013) * 0.35);
      vec2 pId = floor(pCell);
      vec2 pF = fract(pCell);
      float hedgeEdge = 1.0 - smoothstep(0.025, 0.075, min(min(pF.x, 1.0 - pF.x), min(pF.y, 1.0 - pF.y)));
      float parcelPick = hash21(pId);
      float rowWarp = vNoise(vWorldPos.xz * 0.014) * 1.4;
      vec2 pFreq = parcelPick < 0.35 ? vec2(1.45, 0.45) : vec2(0.42, 1.38);
      float rowRaw = smoothstep(0.28, 0.74, 0.5 + 0.5 * sin(dot(vWorldPos.xz, pFreq) + rowWarp));
      float lavAa = 1.0 - smoothstep(45.0, 260.0, camDist);
      float farStripe = 0.5 + 0.28 * sin(dot(vWorldPos.xz, pFreq * 0.25) + parcelPick * 6.28) * (1.0 - smoothstep(240.0, 880.0, camDist));
      float rowBand = mix(farStripe, rowRaw, lavAa);
      vec3 lavDeep = vec3(0.11, 0.04, 0.34);
      vec3 lavBright = vec3(0.42, 0.22, 0.78);
      vec3 lavFurrow = vec3(0.48, 0.39, 0.28);
      vec3 lavStrip = mix(mix(lavFurrow, lavDeep, 0.68), lavBright, rowBand);
      vec3 wheatStrip = mix(vec3(0.76, 0.56, 0.20), vec3(0.92, 0.76, 0.34), mix(0.55, rowRaw, lavAa));
      vec3 ochreOlive = mix(vec3(0.54, 0.44, 0.28), vec3(0.32, 0.52, 0.22), smoothstep(0.3, 0.75, vNoise(vWorldPos.xz * 0.02)));
      vec3 provField = parcelPick < 0.44 ? lavStrip : (parcelPick < 0.74 ? wheatStrip : ochreOlive);
      float flatPlateau = smoothstep(0.76, 0.92, baseN.y);
      if (parcelPick < 0.44) {
        float rowDeriv = cos(dot(vWorldPos.xz, pFreq) + rowWarp) * lavAa * flatPlateau;
        lavNormOff = vec3(pFreq.x, 0.0, pFreq.y) * rowDeriv * 0.42;
      }
      grassCol = mix(grassCol, mix(provField, vec3(0.18, 0.34, 0.18), hedgeEdge * 0.65), flatPlateau * (uDiorama < 0.5 ? 0.92 : 0.80));
    } else if (uBiomeMode < 2.5) {
      // Biome Mode 2: Soft Kazuo Oga pastoral patchwork — sage pastures, golden wheat, vineyards & hedgerows (zero barcode stripes!)
      vec2 pCell = vWorldPos.xz * 0.0046 + vec2(vNoise(vWorldPos.xz * 0.0016) * 0.42, vNoise(vWorldPos.xz * 0.0016 + vec2(4.2, -1.9)) * 0.42);
      vec2 pId = floor(pCell);
      vec2 pF = fract(pCell);
      float hedgeEdge = 1.0 - smoothstep(0.025, 0.085, min(min(pF.x, 1.0 - pF.x), min(pF.y, 1.0 - pF.y)));
      float parcelPick = hash21(pId);
      vec2 vineFreq = parcelPick < 0.23 ? vec2(1.25, 0.48) : vec2(-0.48, 1.25);
      float trellisRaw = smoothstep(0.32, 0.72, 0.5 + 0.5 * sin(dot(vWorldPos.xz, vineFreq) + parcelPick * 6.28));
      float rowAa = 1.0 - smoothstep(32.0, 130.0, camDist);
      float trellis = mix(0.5, trellisRaw, rowAa);
      float swath = smoothstep(0.22, 0.78, vNoise(vWorldPos.xz * 0.015 + parcelPick * 5.1));
      vec3 vineyardRow = mix(vec3(0.44, 0.42, 0.24), vec3(0.24, 0.46, 0.20), trellis);
      vec3 wheatCol = mix(vec3(0.68, 0.56, 0.24), vec3(0.84, 0.72, 0.34), swath * 0.65 + 0.18);
      vec3 sageMeadow = mix(vec3(0.22, 0.46, 0.22), vec3(0.36, 0.56, 0.26), swath);
      vec3 fieldCol = parcelPick < 0.34 ? vineyardRow : (parcelPick < 0.62 ? wheatCol : sageMeadow);
      float plotMask = smoothstep(0.76, 0.92, baseN.y);
      grassCol = mix(grassCol, mix(fieldCol, vec3(0.14, 0.30, 0.16), hedgeEdge * 0.72), plotMask * (uDiorama < 0.5 ? 0.68 : 0.52));
    } else if (uBiomeMode < 3.5) {
      // Biome Mode 3: Mont Ventoux bald lunar limestone scree summit cone (altitude-driven) OR Coastal Chalk sea cliffs
      if (uMountainMode > 0.5) {
        float screeNoise = (vNoise(vWorldPos.xz * 0.008) - 0.5) * 90.0 + (vNoise(vWorldPos.xz * 0.025) - 0.5) * 35.0;
        float lunarPeak = smoothstep(310.0, 560.0, vWorldPos.y + screeNoise);
        float stoneFacet = 0.90 + 0.14 * vNoise(vWorldPos.xz * 0.04);
        vec3 lunarScree = vec3(0.86, 0.84, 0.79) * stoneFacet;
        cliffMask = max(cliffMask, lunarPeak * 0.88);
        grassCol = mix(grassCol, lunarScree, lunarPeak * 0.84);
        cliffCol = mix(cliffCol, vec3(0.92, 0.90, 0.86), lunarPeak * 0.88);
      } else {
        float strata = 0.91 + 0.11 * sin(vWorldPos.y * 0.46 + sin(vWorldPos.x * 0.018) * 1.1);
        float flintSeam = smoothstep(0.92, 0.985, abs(sin(vWorldPos.y * 0.28 + sin(vWorldPos.x * 0.014) * 0.9)));
        float chalkBand = smoothstep(0.70, 0.38, baseN.y) * smoothstep(3.0, 20.0, vWorldPos.y);
        cliffMask = max(cliffMask, chalkBand);
        vec3 ivoryChalk = mix(cliffCol * vec3(1.16, 1.14, 1.08), vec3(0.96, 0.94, 0.89) * strata, 0.84);
        cliffCol = mix(ivoryChalk, vec3(0.46, 0.48, 0.52), flintSeam * 0.28);
      }
    } else if (uBiomeMode < 4.5) {
      // Biome Mode 4: Volcanic Auvergne emerald craters & dark basalt outcrops
      grassCol *= vec3(0.84, 1.08, 0.76);
      cliffCol = mix(cliffCol * vec3(0.56, 0.54, 0.56), vec3(0.24, 0.22, 0.26), 0.44);
    } else if (uBiomeMode < 5.5) {
      // Biome Mode 5: Lush manicured emerald Champ de Mars & Tuileries gardens framed by cool Parisian limestone avenues
      float quayZone = smoothstep(0.82, 0.95, baseN.y);
      vec3 parterre = mix(vec3(0.18, 0.46, 0.21), vec3(0.30, 0.58, 0.25), meadowPatch);
      vec2 flagUv = fract(vWorldPos.xz * 1.15);
      float paverMortar = smoothstep(0.05, 0.14, min(flagUv.x, 1.0 - flagUv.x)) * smoothstep(0.05, 0.14, min(flagUv.y, 1.0 - flagUv.y));
      float stoneAa = 1.0 - smoothstep(16.0, 56.0, camDist);
      vec3 limestoneTone = vec3(0.42, 0.43, 0.46) * (0.94 + 0.08 * vNoise(vWorldPos.xz * 0.38));
      vec3 cityStone = mix(limestoneTone, mix(limestoneTone * 0.84, limestoneTone, paverMortar), stoneAa);
      float inPark = smoothstep(-860.0, -760.0, vWorldPos.x) * (1.0 - smoothstep(190.0, 235.0, vWorldPos.x)) * smoothstep(-160.0, -80.0, vWorldPos.z) * (1.0 - smoothstep(740.0, 820.0, vWorldPos.z));
      float tuileriesEast = (1.0 - smoothstep(120.0, 190.0, abs(vWorldPos.z - 220.0))) * smoothstep(285.0, 340.0, vWorldPos.x);
      float parkMask = max(inPark, tuileriesEast * 0.92);
      float centralAxis = (1.0 - smoothstep(12.0, 19.0, abs(vWorldPos.z - 80.0))) * inPark;
      float seineQuay = 1.0 - smoothstep(28.0, 52.0, abs(vWorldPos.x - 255.0));
      float eiffelPlaza = 1.0 - smoothstep(45.0, 82.0, length(vWorldPos.xz - vec2(-340.0, 245.0)));
      vec3 parisSurface = mix(cityStone, parterre, parkMask * 0.94);
      grassCol = mix(grassCol, mix(parisSurface, cityStone * 1.04, max(max(centralAxis, seineQuay), eiffelPlaza * 0.85)), quayZone * 0.94);
    } else if (uBiomeMode < 6.5) {
      // Biome Mode 6: Mount Fuji dark charcoal-indigo volcanic scoria & clean spring foothills
      float fujiConeSlope = smoothstep(0.90, 0.56, baseN.y) * smoothstep(95.0, 260.0, vWorldPos.y);
      cliffMask = max(cliffMask, fujiConeSlope * 0.92);
      vec3 basaltTone = mix(vec3(0.18, 0.21, 0.30), vec3(0.32, 0.36, 0.46), smoothstep(0.0, 0.55, dot(baseN, uSunDir)));
      cliffCol = mix(cliffCol, basaltTone, smoothstep(85.0, 235.0, vWorldPos.y) * 0.92);
    } else if (uBiomeMode < 7.5) {
      // Biome Mode 7: Anatolian volcanic tuff — textured cream/apricot tuff slopes, rose-ochre ridges & scattered dry sagebrush
      float tuffWave = vNoise(vWorldPos.xz * 0.008) * 0.55 + vNoise(vWorldPos.xz * 0.028) * 0.30 + vNoise(vWorldPos.xz * 0.085) * 0.15;
      float gullyRib = smoothstep(0.45, 0.85, 0.5 + 0.5 * sin(vWorldPos.y * 0.34 + vNoise(vWorldPos.xz * 0.015) * 3.0));
      float scrubPocket = smoothstep(0.54, 0.82, vNoise(vWorldPos.xz * 0.016 + vec2(3.1, -2.7)));
      vec3 creamTuff = vec3(0.86, 0.74, 0.56);
      vec3 apricotTuff = vec3(0.75, 0.48, 0.34);
      vec3 drySage = vec3(0.45, 0.48, 0.33);
      vec3 anatolianGround = mix(creamTuff, apricotTuff, smoothstep(0.24, 0.76, tuffWave * 0.75 + gullyRib * 0.25));
      grassCol = mix(anatolianGround, drySage, scrubPocket * 0.52);
      float strataBand = 0.5 + 0.5 * sin(vWorldPos.y * 0.26 + vNoise(vWorldPos.xz * 0.015) * 2.2);
      cliffCol = mix(vec3(0.74, 0.50, 0.38), vec3(0.91, 0.80, 0.65), smoothstep(0.2, 0.8, strataBand));
    } else if (uBiomeMode < 8.5) {
      // Biome Mode 8: Arid Santorini volcanic caldera — dusty Aegean scrub & gritty charcoal-rust basalt cliffs (no stripes!)
      float aridPatch = smoothstep(0.24, 0.78, vNoise(vWorldPos.xz * 0.014));
      grassCol = mix(vec3(0.40, 0.38, 0.30), vec3(0.31, 0.33, 0.25), aridPatch);
      float bandNoise = vNoise(vWorldPos.xz * 0.012) * 3.8 + vNoise(vWorldPos.xz * 0.045) * 1.4;
      float layerWave = 0.5 + 0.5 * sin(vWorldPos.y * 0.14 + bandNoise);
      float rustPocket = smoothstep(0.48, 0.84, vNoise(vWorldPos.xz * 0.018 + vec2(vWorldPos.y * 0.02, -1.7)));
      vec3 basaltDark = cliffCol * vec3(0.46, 0.42, 0.43);
      vec3 pumiceAsh = cliffCol * vec3(0.88, 0.82, 0.75);
      vec3 scoriaRust = cliffCol * vec3(0.74, 0.44, 0.36);
      cliffCol = mix(basaltDark, pumiceAsh, smoothstep(0.32, 0.78, layerWave) * 0.62);
      cliffCol = mix(cliffCol, scoriaRust, rustPocket * 0.45);
      cliffMask = max(cliffMask, smoothstep(0.82, 0.54, baseN.y));
    } else if (uBiomeMode < 9.5) {
      // Biome Mode 9: Dolomites sheer pale rose-cream Tre Cime limestone faces & alpine scree over emerald-gold valleys
      float goldLarch = smoothstep(0.36, 0.78, meadowPatch);
      grassCol = mix(grassCol, grassCol * vec3(1.10, 0.96, 0.64), goldLarch * 0.36);
      float screeZone = smoothstep(145.0, 265.0, vWorldPos.y + (vNoise(vWorldPos.xz * 0.015) - 0.5) * 40.0) * smoothstep(0.94, 0.72, baseN.y);
      float wallRock = smoothstep(0.84, 0.50, baseN.y) * smoothstep(90.0, 220.0, vWorldPos.y);
      cliffMask = max(cliffMask, max(screeZone * 0.85, wallRock));
      float dStrata = 0.5 + 0.5 * sin(vWorldPos.y * 0.19 + vNoise(vWorldPos.xz * 0.014) * 2.2);
      float sunFacet = smoothstep(-0.08, 0.52, dot(baseN, uSunDir));
      vec3 doloWarm = mix(vec3(0.76, 0.72, 0.68), vec3(0.93, 0.87, 0.80), dStrata * 0.6 + 0.4);
      vec3 doloCool = vec3(0.42, 0.48, 0.59);
      cliffCol = mix(doloCool, doloWarm, sunFacet);
    } else if (uBiomeMode < 10.5) {
      // Biome Mode 10: Amalfi sunlit warm Italian limestone coast — preserve lush green hills on slopes < 38 deg
      cliffMask *= smoothstep(0.74, 0.44, baseN.y);
      cliffCol = mix(cliffCol, vec3(0.88, 0.79, 0.63), 0.55);
    } else if (uBiomeMode < 11.5) {
      // Biome Mode 11: Cingles de Bertí — dry sage-olive plateau, dark holm-oak mottling, stacked pale limestone bands
      float holmPatch = smoothstep(0.38, 0.72, vNoise(vWorldPos.xz * 0.021 + vec2(-3.3, 1.7)));
      float dryPatch = smoothstep(0.30, 0.76, meadowPatch);
      vec3 sageDry = mix(vec3(0.46, 0.47, 0.28), vec3(0.64, 0.58, 0.34), dryPatch);
      vec3 holmDark = vec3(0.17, 0.27, 0.15);
      grassCol = mix(sageDry, holmDark, holmPatch * 0.58);
      float bandRise = smoothstep(0.86, 0.56, baseN.y) * smoothstep(24.0, 70.0, vWorldPos.y);
      cliffMask = max(cliffMask, bandRise);
      float strata = 0.5 + 0.5 * sin(vWorldPos.y * 0.42 + vNoise(vWorldPos.xz * 0.012) * 2.4);
      float redSeam = smoothstep(0.70, 0.92, vNoise(vec2(vWorldPos.x * 0.004, vWorldPos.y * 0.09)));
      float cSun = smoothstep(-0.10, 0.56, dot(baseN, uSunDir));
      vec3 limePale = mix(vec3(0.62, 0.58, 0.52), vec3(0.93, 0.88, 0.78), cSun);
      cliffCol = mix(limePale * (0.88 + 0.16 * strata), vec3(0.74, 0.46, 0.32), redSeam * 0.42);
    } else if (uBiomeMode < 12.5) {
      // Biome Mode 12: Rocacorba — humid oak and chestnut forest floor, moss and leaf litter, dark conglomerate outcrops
      float litter = smoothstep(0.42, 0.80, vNoise(vWorldPos.xz * 0.034 + vec2(5.1, -0.7)));
      float clearing = smoothstep(0.62, 0.86, meadowPatch) * smoothstep(0.90, 0.97, baseN.y);
      vec3 mossDeep = vec3(0.14, 0.32, 0.12);
      vec3 mossLit = vec3(0.26, 0.48, 0.16);
      vec3 woodFloor = mix(mossDeep, mossLit, smoothstep(0.0, 0.6, dot(baseN, uSunDir)));
      woodFloor = mix(woodFloor, vec3(0.40, 0.28, 0.16), litter * 0.34);
      grassCol = mix(woodFloor, grassCol * vec3(0.92, 1.10, 0.78), clearing * 0.7);
      float conglom = smoothstep(0.30, 0.74, vNoise(vWorldPos.xz * 0.05));
      cliffMask = max(cliffMask, smoothstep(0.66, 0.42, baseN.y) * smoothstep(60.0, 160.0, vWorldPos.y));
      cliffCol = mix(vec3(0.34, 0.31, 0.29), vec3(0.56, 0.48, 0.40), conglom) * (0.9 + 0.2 * smoothstep(-0.1, 0.6, dot(baseN, uSunDir)));
    } else {
      // Biome Mode 13: Vallter — yellow-green alpine pasture, juniper dots, granite scree and cool grey cirque walls
      float altPasture = smoothstep(180.0, 520.0, vWorldPos.y + (vNoise(vWorldPos.xz * 0.006) - 0.5) * 80.0);
      vec3 valleyGreen = grassCol * vec3(0.82, 1.04, 0.72);
      vec3 alpGold = mix(vec3(0.40, 0.50, 0.20), vec3(0.56, 0.58, 0.26), meadowPatch);
      grassCol = mix(valleyGreen, alpGold, altPasture * 0.86);
      float juniper = smoothstep(0.80, 0.92, vNoise(vWorldPos.xz * 0.11));
      grassCol = mix(grassCol, vec3(0.16, 0.26, 0.18), juniper * altPasture * 0.55);
      float scree = smoothstep(380.0, 620.0, vWorldPos.y + (vNoise(vWorldPos.xz * 0.012) - 0.5) * 110.0) * smoothstep(0.95, 0.70, baseN.y);
      float granite = smoothstep(0.80, 0.50, baseN.y) * smoothstep(120.0, 300.0, vWorldPos.y);
      cliffMask = max(cliffMask, max(scree * 0.9, granite));
      float gSun = smoothstep(-0.10, 0.58, dot(baseN, uSunDir));
      vec3 graniteCol = mix(vec3(0.36, 0.40, 0.47), vec3(0.74, 0.75, 0.76), gSun) * (0.9 + 0.18 * vNoise(vWorldPos.xz * 0.07));
      cliffCol = graniteCol;
    }
  }
  if (uDiorama < 0.5 && uMountainMode < 0.5 && (uBiomeMode < 2.5 || (uBiomeMode > 3.5 && uBiomeMode < 6.5))) {
    // Painterly golden-ochre sandstone ledges keeping painted grain & sedimentary layers (no checkerboard grid!)
    float texLum = dot(cliffCol, vec3(0.30, 0.59, 0.11));
    vec3 cliffFlatN = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)) + vec3(0.0, 1e-6, 0.0));
    float cWarp = vNoise(vWorldPos.xz * 0.04) * 3.2;
    float cCrack = smoothstep(0.86, 0.97, abs(sin((vWorldPos.y + cWarp) * 0.52))) * 0.36;
    float cSun = smoothstep(-0.15, 0.58, dot(mix(baseN, cliffFlatN, 0.45), uSunDir));
    vec3 cliffPlane = mix(vec3(0.72, 0.55, 0.36), vec3(0.96, 0.80, 0.52), smoothstep(0.18, 0.74, cSun)) * (0.78 + 0.42 * texLum);
    cliffCol = mix(cliffPlane, vec3(0.32, 0.24, 0.19), clamp(cCrack, 0.0, 0.46));
  }
  float farLandscape = 0.0;
  if (uMountainMode > 0.5 && (uBiomeMode < 5.5 || uBiomeMode > 10.5)) {
    farLandscape = smoothstep(
      200.0,
      1800.0,
      max(
        max(vWorldPos.x - 680.0, -2850.0 - vWorldPos.x),
        max(vWorldPos.z - 1280.0, -1900.0 - vWorldPos.z)
      )
    );
    float farMtnMask = farLandscape * smoothstep(260.0, 560.0, vWorldPos.y);
    float farValleyMask = farLandscape * (1.0 - smoothstep(200.0, 420.0, vWorldPos.y));
    vec2 rxz = mat2(0.819, -0.574, 0.574, 0.819) * vWorldPos.xz;
    float pFieldA = smoothstep(0.32, 0.72, vNoise(vWorldPos.xz * 0.0014));
    float pFieldB = smoothstep(0.30, 0.74, vNoise(vWorldPos.xz * 0.0036 + vec2(4.2, -2.1)));
    float hamletHint = smoothstep(0.84, 0.94, vNoise(vWorldPos.xz * 0.0085 + vec2(-3.1, 5.4)));
    float hedge = 1.0 - smoothstep(0.0, 0.13, abs(fract(rxz.x * 0.0024 + pFieldB * 0.35) - 0.5));
    float hedgeZ = 1.0 - smoothstep(0.0, 0.13, abs(fract(rxz.y * 0.0027 - pFieldA * 0.3) - 0.5));
    float valleyRiver = smoothstep(0.92, 0.985, 1.0 - abs(vNoise(vec2(vWorldPos.x * 0.0008, vWorldPos.z * 0.0004)) - 0.48) * 18.0);
    vec3 valleyPatch = mix(vec3(0.16, 0.32, 0.23), vec3(0.31, 0.46, 0.27), pFieldA);
    valleyPatch = mix(valleyPatch, vec3(0.44, 0.52, 0.32), smoothstep(0.52, 0.88, pFieldA) * 0.48);
    valleyPatch = mix(valleyPatch, vec3(0.36, 0.42, 0.28), pFieldB * 0.32);
    valleyPatch = mix(valleyPatch, vec3(0.14, 0.28, 0.19), max(hedge, hedgeZ) * 0.56);
    valleyPatch = mix(valleyPatch, vec3(0.84, 0.68, 0.52), hamletHint * 0.68);
    valleyPatch = mix(valleyPatch, vec3(0.42, 0.64, 0.74), valleyRiver * 0.55);
    grassCol = mix(grassCol, valleyPatch, farValleyMask * 0.88);
    float farSunlit = smoothstep(-0.08, 0.58, dot(baseN, uSunDir));
    vec3 farMtnCol = uDiorama < 0.5
      ? mix(vec3(0.18, 0.40, 0.72), vec3(0.46, 0.70, 0.92), farSunlit)
      : mix(vec3(0.18, 0.30, 0.40), vec3(0.36, 0.46, 0.50), farSunlit);
    grassCol = mix(grassCol, farMtnCol, farMtnMask * 0.86);

    float farCliff = farMtnMask * smoothstep(0.80, 0.52, baseN.y);
    float highSlopeRock = smoothstep(690.0, 820.0, vWorldPos.y) * smoothstep(0.60, 0.34, baseN.y);
    cliffMask = max(cliffMask, max(highSlopeRock, farCliff * 0.85));
    float rockWarp = vNoise(vWorldPos.xz * 0.012);
    float warmPatch = smoothstep(0.28, 0.74, vNoise(vWorldPos.xz * 0.015 + vec2(rockWarp * 0.4, -rockWarp * 0.3)));
    vec3 montRose = cliffCol * vec3(1.08, 0.92, 0.83);
    vec3 montSlate = cliffCol * vec3(0.84, 0.87, 0.97);
    vec3 montConglom = mix(montSlate, montRose, warmPatch) * (0.94 + 0.10 * rockWarp);
    if (uBiomeMode < 10.5) cliffCol = mix(cliffCol, montConglom, 0.55);
  }

  // Localized sunlit agricultural olive terrace contour walls on inland hillsides
  float terracePocket = smoothstep(0.54, 0.76, vNoise(vWorldPos.xz * 0.0055 + vec2(1.7, 3.1)));
  float terracePhase = fract((vWorldPos.y + sin(vWorldPos.x * 0.015) * 1.4) / 7.2);
  float isHillBand = (1.0 - uMountainMode) * smoothstep(18.0, 34.0, vWorldPos.y) * (1.0 - smoothstep(95.0, 132.0, vWorldPos.y));
  float gentleSlope = smoothstep(0.94, 0.85, baseN.y) * smoothstep(0.70, 0.82, baseN.y);
  float terraceWallBand = (1.0 - smoothstep(0.09, 0.20, terracePhase)) * isHillBand * gentleSlope * terracePocket;
  vec3 wallTex = texture2D(tStone, vec2((vWorldPos.x + vWorldPos.z) * 0.085, vWorldPos.y * 0.25)).rgb * vec3(0.78, 0.76, 0.68);

  // Golden-cream sandy Mediterranean beach strictly for Sea stages; suppressed on Santorini volcanic caldera & Amalfi sheer cliffs
  float hAboveWater = vWorldPos.y - uWaterSurfaceY;
  float shoreTrim = abs(uBiomeMode - 8.0) < 0.5 ? 0.0 : (abs(uBiomeMode - 10.0) < 0.5 ? 0.14 : (uIsSea > 0.5 ? 1.0 : (uIsLake > 0.5 ? 0.18 : 0.42)));
  float sandMaxH = uIsSea > 0.5 ? 2.55 : (uIsLake > 0.5 ? 0.65 : 0.95);
  float sandZone = (1.0 - smoothstep(0.15, sandMaxH, hAboveWater)) * smoothstep(0.76, 0.94, baseN.y);
  sandZone *= shoreTrim;
  vec3 drySand = uMountainMode > 0.5
    ? vec3(0.65, 0.62, 0.54) * (0.92 + 0.12 * vNoise(vWorldPos.xz * 0.6))
    : vec3(0.93, 0.86, 0.70) * (0.94 + 0.08 * vNoise(vWorldPos.xz * 0.3));
  vec3 wetSand = uMountainMode > 0.5 ? vec3(0.38, 0.40, 0.36) : vec3(0.76, 0.68, 0.54);
  vec3 sandCol = mix(wetSand, drySand, smoothstep(-0.15, 0.65, hAboveWater));

  // Suppress Catalan hillside terrace wall band on non-Catalan desert/caldera/volcano biomes
  float biomeTerraceSuppress = uBiomeMode > 6.5 ? 0.0 : 1.0;
  vec3 albedo = mix(grassCol, wallTex, terraceWallBand * 0.74 * biomeTerraceSuppress);
  albedo = mix(albedo, cliffCol, cliffMask);
  albedo = mix(albedo, sandCol, sandZone);

  if (uMountainMode > 0.5 && farLandscape > 0.01) {
    float snowNoise = (vNoise(vWorldPos.xz * 0.0045) - 0.5) * 140.0;
    float sunRidge = smoothstep(0.15, 0.75, dot(baseN, uSunDir));
    float snowMask = farLandscape * smoothstep(-8200.0, -11200.0, vWorldPos.z) * smoothstep(1380.0, 1650.0, vWorldPos.y + snowNoise) * smoothstep(0.40, 0.72, baseN.y) * (0.45 + 0.55 * sunRidge);
    albedo = mix(albedo, vec3(0.84, 0.87, 0.93), snowMask * 0.34);
  }
  if (uSnowLineY > 10.0) {
    if (abs(uBiomeMode - 6.0) < 0.5) {
      float fAng = atan(vWorldPos.z + 2150.0, vWorldPos.x - 960.0);
      float gullyDip = 68.0 * sin(fAng * 13.0 + sin(fAng * 5.0) * 1.4) + 34.0 * sin(fAng * 23.0 + 1.2) + 26.0 * (vNoise(vWorldPos.xz * 0.008) - 0.5);
      float fujiSnow = smoothstep(uSnowLineY - 20.0, uSnowLineY + 75.0, vWorldPos.y + gullyDip);
      vec3 fujiSnowCol = mix(vec3(0.60, 0.73, 0.94), vec3(0.97, 0.98, 1.0), smoothstep(-0.08, 0.44, dot(baseN, uSunDir)));
      albedo = mix(albedo, fujiSnowCol, fujiSnow * 0.96);
    } else {
      float localSnowNoise = (vNoise(vWorldPos.xz * 0.018) - 0.5) * 48.0 + (vNoise(vWorldPos.xz * 0.0055) - 0.5) * 70.0;
      float alpineRidge = smoothstep(uSnowLineY, uSnowLineY + 145.0, vWorldPos.y + localSnowNoise);
      float snowGlacierVein = smoothstep(0.42, 0.78, vNoise(vWorldPos.xz * 0.0042 + vec2(3.1, -1.8)));
      float alpineSlope = smoothstep(0.62, 0.88, baseN.y) * mix(1.0, snowGlacierVein, smoothstep(900.0, 2400.0, camDist));
      float rockRibs = smoothstep(0.82, 0.42, baseN.y) * smoothstep(uSnowLineY - 55.0, uSnowLineY + 110.0, vWorldPos.y + localSnowNoise);
      vec3 graniteFacet = mix(vec3(0.18, 0.26, 0.46), vec3(0.46, 0.54, 0.70), smoothstep(0.06, 0.54, dot(baseN, uSunDir)));
      albedo = mix(albedo, graniteFacet, rockRibs * 0.86);
      float alpineSnow = alpineRidge * alpineSlope;
      vec3 snowAlbedo = mix(vec3(0.40, 0.58, 0.88), vec3(0.86, 0.90, 0.96), smoothstep(0.10, 0.54, dot(baseN, uSunDir)));
      albedo = mix(albedo, snowAlbedo, alpineSnow * (1.0 - smoothstep(1600.0, 4200.0, camDist) * 0.45));
    }
  }

  // Warm Mediterranean limestone courtyard & village street stone fabric strictly on flat ground (zero cliff spill!)
  vec3 urbanStone = texture2D(tStone, vWorldPos.xz * (uMountainMode > 0.5 ? 0.58 : 0.24)).rgb * (uMountainMode > 0.5 ? vec3(0.98, 0.94, 0.86) : vec3(1.10, 1.04, 0.94));
  if (uDiorama < 0.5 && uMountainMode < 0.5) {
    float pRowA = floor(vWorldPos.z * 0.85);
    vec2 pGrid = vec2(vWorldPos.x * 0.65 + mod(pRowA, 2.0) * 0.5, vWorldPos.z * 0.85);
    vec2 pF = fract(pGrid);
    float pEdge = 1.0 - smoothstep(0.03, 0.11, min(min(pF.x, 1.0 - pF.x) * 0.72, min(pF.y, 1.0 - pF.y)));
    float pTone = 0.88 + 0.18 * hash21(floor(pGrid));
    vec3 warmQuay = mix(vec3(0.56, 0.49, 0.39), vec3(0.70, 0.63, 0.51), 0.5) * pTone;
    urbanStone = mix(urbanStone * 0.30 + warmQuay * 0.70, vec3(0.38, 0.33, 0.28), pEdge * 0.42);
  }
  float flatMask = uMountainMode > 0.5 ? smoothstep(0.85, 0.95, baseN.y) : smoothstep(0.74, 0.90, baseN.y);
  float urbanMask = clamp(vUrban * flatMask * (1.0 - cliffMask * 0.88) * (1.0 - sandZone * 0.85), 0.0, 0.9);
  albedo = mix(albedo, urbanStone, urbanMask);

  // Tangent-space normal perturbation blended between grass and stratified cliff
  vec3 gN = perturbNormal(baseN, vWorldPos, gUv, grassMapN, uDiorama > 0.5 ? 0.05 : 0.24);
  vec3 cN = perturbNormal(baseN, vWorldPos, vWorldPos.xz * 0.044, cliffMapN, uDiorama > 0.5 ? 0.22 : (uMountainMode > 0.5 ? 0.48 : 0.44));
  vec3 N = normalize(mix(gN, cN, cliffMask) + lavNormOff * (1.0 - cliffMask));
  if (uDiorama < 0.5) {
    // Crisp anime hillside cel folds on rolling terrain ridges so grass hills avoid smooth WebGL plastic gradients
    vec3 hillFlatN = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)) + vec3(0.0, 1e-6, 0.0));
    // Keep long valley slopes soft and cut crisp planes into cliff faces.
    if (dot(hillFlatN, baseN) < 0.0) hillFlatN = -hillFlatN;
    N = normalize(mix(N, hillFlatN, mix(0.46, 0.84, cliffMask)));
    albedo *= mix(vec3(1.04, 1.0, 0.91), vec3(1.08, 1.035, 0.99), cliffMask);
  }

  if (uDiorama > 0.5) {
    // Pure isotropic matte sculpted clay, organic triangular clay facet relief, flagstone urban promenade & Montserrat strata
    vec3 flatN = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)) + vec3(0.0, 1e-6, 0.0));
    vec2 r1 = mat2(0.82, -0.57, 0.57, 0.82) * vWorldPos.xz;
    vec2 r2 = mat2(0.38, 0.92, -0.92, 0.38) * vWorldPos.xz;
    float nearFacet = 1.0 - smoothstep(160.0, 820.0, camDist);
    // Smooth warped organic facet perturbation (avoids rectilinear grid squares on flat Jura meadows)
    float wFacetA = vNoise(r1 * 0.085 + vec2(vNoise(r2 * 0.04) * 1.4));
    float wFacetB = vNoise(r2 * 0.075 - vec2(vNoise(r1 * 0.035) * 1.2));
    vec3 orgFacetN = normalize(vec3((wFacetA - 0.5) * 0.18, 1.0, (wFacetB - 0.5) * 0.18));
    N = normalize(mix(mix(baseN, flatN, 0.78), orgFacetN, 0.24 * nearFacet * smoothstep(0.65, 0.95, baseN.y)));

    float clayMacro = smoothstep(0.18, 0.82, vNoise(r1 * 0.012) * 0.6 + vNoise(r2 * 0.005) * 0.4);
    float clayPatch = vNoise(r2 * 0.055);
    float hollowCool = smoothstep(0.30, 0.78, vNoise(r1 * 0.008 + vec2(4.1, -2.3)));
    float woodDark = forestPatch * smoothstep(20.0, 72.0, vWorldPos.y) * smoothstep(0.55, 0.95, baseN.y);
    vec3 oliveDeep = vec3(0.15, 0.27, 0.11);
    vec3 oliveMid = vec3(0.26, 0.39, 0.16);
    vec3 oliveSun = vec3(0.41, 0.48, 0.21);
    vec3 clayHue = mix(oliveDeep, mix(oliveMid, oliveSun, clayMacro), 0.38 + 0.62 * clayPatch);
    clayHue = mix(clayHue, vec3(0.18, 0.32, 0.18), hollowCool * 0.28);
    clayHue *= mix(1.0, 0.58, woodDark * 0.68);
    clayHue *= 1.0 + (wFacetA - 0.5) * 0.07 * nearFacet;

    float aLum = dot(albedo, vec3(0.299, 0.587, 0.114));
    vec3 coastalClayRock = vec3(0.54, 0.45, 0.36) * mix(0.72, 1.18, clamp(aLum * 1.2, 0.25, 1.0));
    float cliffStrata = 0.88 + 0.22 * sin(vWorldPos.y * 0.11 + sin(vWorldPos.x * 0.022) * 2.1);
    vec3 montClayRock = mix(cliffCol * vec3(1.04, 0.95, 0.88), vec3(0.46, 0.36, 0.31), 0.16) * cliffStrata;
    vec3 clayRock = uMountainMode > 0.5 ? montClayRock : coastalClayRock;

    // Staggered carved limestone flagstones on village plazas & sweeping seafront promenade (urbanMask)
    float uRow = floor(vWorldPos.z * 0.85);
    vec2 uSlabG = vec2(vWorldPos.x * 0.62 + mod(uRow, 2.0) * 0.5, vWorldPos.z * 0.85);
    vec2 uSlabF = fract(uSlabG);
    float uJoint = min(min(uSlabF.x, 1.0 - uSlabF.x) * 0.72, min(uSlabF.y, 1.0 - uSlabF.y));
    float uMortar = 1.0 - smoothstep(0.03, 0.12, uJoint);
    float uTileTone = 0.86 + 0.24 * hash21(floor(uSlabG));
    vec3 clayUrban = vec3(0.44, 0.39, 0.31) * uTileTone;
    clayUrban = mix(clayUrban, vec3(0.22, 0.17, 0.13), uMortar * 0.56);

    vec3 claySand = vec3(0.68, 0.61, 0.42) * (0.94 + 0.10 * clayPatch);
    vec3 dioAlbedo = mix(clayHue, clayRock, cliffMask);
    if (abs(uBiomeMode - 7.0) < 0.5) {
      dioAlbedo = mix(grassCol, cliffCol, cliffMask);
    } else if (abs(uBiomeMode - 8.0) < 0.5) {
      dioAlbedo = mix(mix(vec3(0.41, 0.38, 0.30), vec3(0.32, 0.33, 0.25), clayPatch), cliffCol * 0.96, cliffMask);
    }
    dioAlbedo = mix(dioAlbedo, clayUrban, urbanMask * 0.94);
    dioAlbedo = mix(dioAlbedo, claySand, sandZone);
    if (uSnowLineY > 10.0) {
      if (abs(uBiomeMode - 6.0) < 0.5) {
        float fAng = atan(vWorldPos.z + 2150.0, vWorldPos.x - 960.0);
        float gullyDip = 68.0 * sin(fAng * 13.0 + sin(fAng * 5.0) * 1.4) + 34.0 * sin(fAng * 23.0 + 1.2) + 26.0 * (vNoise(r1 * 0.012) - 0.5);
        float fujiSnow = smoothstep(uSnowLineY - 20.0, uSnowLineY + 75.0, vWorldPos.y + gullyDip);
        dioAlbedo = mix(dioAlbedo, vec3(0.92, 0.94, 0.97), fujiSnow * 0.94);
      } else {
        float localSnowNoise = (vNoise(r1 * 0.016) - 0.5) * 55.0;
        float alpineSnow = smoothstep(uSnowLineY, uSnowLineY + 135.0, vWorldPos.y + localSnowNoise) * smoothstep(0.32, 0.76, baseN.y);
        dioAlbedo = mix(dioAlbedo, vec3(0.84, 0.87, 0.90), alpineSnow * 0.85);
      }
    }
    albedo = dioAlbedo;
  }

  sunVis *= mix(uDiorama < 0.5 ? 0.28 : 0.62, 1.0, vTerrainShade.x);
  sunVis *= atelierCloudShadow(vWorldPos);
  if (uDiorama < 0.5) {
    albedo *= mix(vec3(0.76, 0.84, 0.96), vec3(1.0), vTerrainShade.y);
  }
  vec3 shaded = atelierShade(N, atelierSeasonGround(albedo), sunVis, V, 0.14, 0.24);
  shaded += cliffMask * smoothstep(0.2, 0.8, dot(N, uSunDir)) * sunVis * vec3(0.09, 0.065, 0.025);
  shaded = atelierHaze(shaded, vWorldPos, cameraPosition);

  gl_FragColor = vec4(shaded, 1.0);
  #include <colorspace_fragment>
}
`,
  })
}

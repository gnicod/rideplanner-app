import * as THREE from 'three'
import type { PaintedAtlas } from '../textures/painted-atlas'
import {
  ATELIER_FRAG_HEAD,
  ATELIER_VERT_HEAD,
  ATELIER_WORLD_XFORM,
  mergeAtelierUniforms,
  type AtelierSharedUniforms,
} from './atelier-common'

/** Hand-brushed lime-plaster stucco walls with tangent normal relief & roof-eave overhang AO */
export function makeStuccoMaterial(atlas: PaintedAtlas, shared: AtelierSharedUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: true,
    vertexColors: true,
    uniforms: mergeAtelierUniforms(shared, {
      tStucco: { value: atlas.stuccoTex },
      tStuccoNrm: { value: atlas.stuccoNrm },
    }),
    vertexShader: /* glsl */ `
${ATELIER_VERT_HEAD}

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vTint;

void main() {
  vUv = uv;
  vTint = vec3(1.0);
  #ifdef USE_COLOR
    vTint *= color;
  #endif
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

uniform sampler2D tStucco;
uniform sampler2D tStuccoNrm;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vTint;

void main() {
  vec3 baseN = normalize(vWorldNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float sunVis = sampleSunVisibility();

  vec2 plasterUv = vWorldPos.xy * 0.16 + vWorldPos.zy * 0.16;
  float warmPlasterWash = 0.94 + 0.12 * (0.5 + 0.5 * sin(vWorldPos.x * 0.045 + vWorldPos.z * 0.039));
  vec3 rawStucco = texture2D(tStucco, plasterUv).rgb;
  vec3 tintCol = vTint;
  if (uDiorama > 0.5) {
    // Velvet matte clay/plaster finish: calm brushstroke noise & shift pale lavender-blue walls toward warm cream/sand/ochre clay
    rawStucco = mix(rawStucco, vec3(0.95, 0.92, 0.86), 0.62);
    warmPlasterWash = 0.98 + 0.04 * (0.5 + 0.5 * sin(vWorldPos.x * 0.045 + vWorldPos.z * 0.039));
    float lumT = dot(tintCol, vec3(0.299, 0.587, 0.114));
    vec3 warmClayWall = vec3(lumT) * vec3(1.06, 0.98, 0.85);
    tintCol = mix(tintCol, warmClayWall, 0.34);
  } else {
    // Anime warm sunlit ivory-cream plaster + gentle tonal cohesion (zero grey/murky walls)
    rawStucco = mix(rawStucco, vec3(0.97, 0.95, 0.90), 0.44);
    warmPlasterWash = 0.97 + 0.05 * (0.5 + 0.5 * sin(vWorldPos.x * 0.045 + vWorldPos.z * 0.039));
    tintCol = mix(tintCol, vec3(dot(tintCol, vec3(0.3, 0.59, 0.11))) * vec3(1.04, 1.00, 0.93), 0.24);
  }
  vec3 albedo = rawStucco * tintCol * warmPlasterWash;

  // Deep under-eave cast shadow overhang & ground plinth contact wash on vertical walls
  float isWall = step(abs(baseN.y), 0.35);
  float eaveStr = uDiorama > 0.5 ? 0.28 : 0.48;
  float plinthStr = uDiorama > 0.5 ? 0.42 : 0.72;
  float eaveBand = smoothstep(uDiorama > 0.5 ? 0.76 : 0.78, 0.98, vUv.y) * isWall;
  float plinthBand = 1.0 - smoothstep(0.0, uDiorama > 0.5 ? 0.18 : 0.15, vUv.y);
  float eaveAO = mix(1.0, eaveStr, eaveBand);
  float plinthAO = mix(plinthStr, 1.0, 1.0 - plinthBand);
  vec3 aoTintCol = uDiorama > 0.5 ? vec3(0.80, 0.66, 0.52) : vec3(0.56, 0.62, 0.86);
  vec3 wallAoTint = mix(vec3(1.0), aoTintCol, clamp(eaveBand * 0.95 + plinthBand * 0.65, 0.0, 1.0));
  albedo *= eaveAO * plinthAO * wallAoTint;

  vec3 nMap = texture2D(tStuccoNrm, plasterUv).rgb;
  vec3 N = perturbNormal(baseN, vWorldPos, plasterUv, nMap, uDiorama > 0.5 ? 0.14 : 0.22);

  vec3 shaded = atelierShade(N, albedo, sunVis, V, 0.12, 0.14);
  if (uDiorama > 0.5) {
    // Soft clay shoulder so bright plaster walls keep matte sculpted warmth instead of clipping flat white
    shaded = mix(shaded, shaded * vec3(0.95, 0.92, 0.87), 0.32);
  }
  // Luminous shadow bounce (periwinkle-cream in Anime avoids muddy grey-purple, warm limestone in Diorama)
  vec3 shadLift = uDiorama > 0.5 ? vec3(0.06, 0.05, 0.03) : vec3(0.08, 0.09, 0.13);
  shaded += albedo * shadLift * (1.0 - sunVis) * isWall;
  shaded = atelierHaze(shaded, vWorldPos, cameraPosition);

  gl_FragColor = vec4(shaded, 1.0);
  #include <colorspace_fragment>
}
`,
  })
}

/** Studio-painted Mediterranean terracotta barrel-tile roof shader with tangent-space tile normal relief */
export function makeRoofTileMaterial(atlas: PaintedAtlas, shared: AtelierSharedUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: true,
    vertexColors: true,
    uniforms: mergeAtelierUniforms(shared, {
      tRoof: { value: atlas.roofTileTex },
      tRoofNrm: { value: atlas.roofTileNrm },
    }),
    vertexShader: /* glsl */ `
${ATELIER_VERT_HEAD}

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vTint;

void main() {
  vUv = uv;
  vTint = vec3(1.0);
  #ifdef USE_COLOR
    vTint *= color;
  #endif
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

uniform sampler2D tRoof;
uniform sampler2D tRoofNrm;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vTint;

void main() {
  vec3 baseN = normalize(vWorldNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float sunVis = sampleSunVisibility();

  float roofPatina = 0.90 + 0.18 * (0.5 + 0.5 * sin(vWorldPos.x * 0.037 - vWorldPos.z * 0.041));
  vec3 rawRoof = texture2D(tRoof, vUv).rgb;
  if (uDiorama > 0.5) {
    roofPatina = 0.95 + 0.10 * (0.5 + 0.5 * sin(vWorldPos.x * 0.037 - vWorldPos.z * 0.041));
  } else {
    // Sun-baked anime terracotta tile striping & per-house tonal variation (prevents identical orange clones)
    float barrelRib = smoothstep(0.28, 0.72, 0.5 + 0.5 * sin(vUv.x * 38.0));
    float hVar = fract(sin(dot(floor(vWorldPos.xz * 0.16), vec2(12.9898, 78.233))) * 43758.5453);
    vec3 houseTone = mix(vec3(0.86, 0.80, 0.78), vec3(1.08, 1.04, 0.92), hVar);
    rawRoof = mix(rawRoof, rawRoof * mix(vec3(0.84, 0.76, 0.72), vec3(1.06, 0.96, 0.84), barrelRib), 0.48) * houseTone;
  }
  vec3 albedo = rawRoof * vTint * roofPatina;
  vec3 nMap = texture2D(tRoofNrm, vUv).rgb;
  vec3 N = perturbNormal(baseN, vWorldPos, vUv, nMap, uDiorama > 0.5 ? 1.45 : 1.05);

  vec3 shaded = atelierShade(N, albedo, sunVis, V, 0.12, 0.25);
  if (uDiorama > 0.5) {
    // Crisp sunlit glazed-terracotta/slate barrel-tile specular sheen + pale terracotta ridge cap + warm eave drip AO
    vec3 H = normalize(uSunDir + V);
    float ridgeDot = max(dot(N, H), 0.0);
    float tileSpec = (pow(ridgeDot, 26.0) * 0.72 + pow(ridgeDot, 10.0) * 0.18) * smoothstep(-0.02, 0.45, dot(N, uSunDir)) * sunVis;
    shaded += mix(vec3(1.0), uSunCol, 0.42) * tileSpec;
    float ridgeCap = smoothstep(0.88, 0.99, vUv.y);
    shaded = mix(shaded, shaded * vec3(1.16, 1.12, 1.04) + vec3(0.03), ridgeCap * 0.45);
    shaded *= mix(0.70, 1.06, smoothstep(0.02, 0.88, vUv.y));
  } else {
    float ridgeCap = smoothstep(0.88, 0.99, vUv.y);
    shaded = mix(shaded, shaded * vec3(1.12, 1.08, 0.98) + vec3(0.025), ridgeCap * 0.40);
    shaded *= mix(vec3(0.74, 0.74, 0.86), vec3(1.04, 1.02, 1.00), smoothstep(0.02, 0.86, vUv.y));
  }
  shaded = atelierHaze(shaded, vWorldPos, cameraPosition);

  gl_FragColor = vec4(shaded, 1.0);
  #include <colorspace_fragment>
}
`,
  })
}

/** Dressed Catalan honey-sandstone ashlar masonry with tangent-space mortar relief & weathering */
export function makeStoneWallMaterial(
  atlas: PaintedAtlas,
  shared: AtelierSharedUniforms,
  mountainMode = false,
  whitewash = false,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: true,
    vertexColors: true,
    uniforms: mergeAtelierUniforms(shared, {
      uWhitewash: { value: whitewash ? 1 : 0 },
      tStone: { value: atlas.stoneWallTex },
      tStoneNrm: { value: atlas.stoneWallNrm },
      uMountainWall: { value: mountainMode ? 1.0 : 0.0 },
    }),
    vertexShader: /* glsl */ `
${ATELIER_VERT_HEAD}

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vTint;

void main() {
  vUv = uv;
  vTint = vec3(1.0);
  #ifdef USE_COLOR
    vTint *= color;
  #endif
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

uniform float uWhitewash;
uniform sampler2D tStone;
uniform sampler2D tStoneNrm;
uniform float uMountainWall;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vTint;

void main() {
  vec3 baseN = normalize(vWorldNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float sunVis = sampleSunVisibility();

  // True triplanar wall projection so diagonal curved parapets never stretch UV along (x+z)
  vec2 uvTop = vWorldPos.xz * 0.65;
  vec2 uvSideX = vec2(vWorldPos.z * 0.24, vWorldPos.y * 0.32);
  vec2 uvSideZ = vec2(vWorldPos.x * 0.24, vWorldPos.y * 0.32);
  float sideBlend = abs(baseN.x) / max(1e-4, abs(baseN.x) + abs(baseN.z));
  vec2 wallProjUv = mix(uvSideZ, uvSideX, sideBlend);
  vec2 stoneUv = abs(baseN.y) > 0.65 ? uvTop : wallProjUv;
  vec3 texStone = texture2D(tStone, stoneUv).rgb;
  // Break large retaining-wall repetition with low-frequency mineral wash & weathered moss dampening
  float macroNoise = 0.5 + 0.5 * sin(vWorldPos.x * 0.032 + vWorldPos.z * 0.027 + sin(vWorldPos.y * 0.14));
  float macroAlt = 0.5 + 0.5 * cos(vWorldPos.x * 0.015 - vWorldPos.z * 0.019 + vWorldPos.y * 0.08);
  vec3 washTint = mix(vec3(0.90, 0.87, 0.82), vec3(1.06, 1.01, 0.94), macroNoise);
  washTint *= mix(vec3(0.93, 0.95, 0.91), vec3(1.03, 1.00, 0.97), macroAlt);
  float baseDamp = mix(uDiorama > 0.5 ? 0.44 : 0.84, 1.0, smoothstep(0.02, uDiorama > 0.5 ? 0.42 : 0.35, vUv.y));
  vec3 albedo = mix(texStone, vec3(dot(texStone, vec3(0.3, 0.59, 0.11))) * vec3(0.98, 0.93, 0.85), uMountainWall * 0.28) * vTint * washTint;
  if (uWhitewash > 0.5) {
    // Limewashed masonry with the underlying joint relief still visible.
    float chalk = dot(texStone, vec3(0.3, 0.59, 0.11));
    albedo = mix(vec3(0.72, 0.77, 0.83), vec3(0.94, 0.94, 0.91), chalk);
    if (baseN.y > 0.65) albedo *= 0.70 + 0.24 * chalk;
  }
  if (abs(baseN.y) <= 0.65) albedo *= baseDamp;
  if (uDiorama > 0.5) {
    // Sculpted Townscaper-style ashlar stone blocks on retaining/parapet walls & dressed flagstone pavers on promenade!
    if (abs(baseN.y) > 0.65) {
      float pRow = floor(vWorldPos.z * 0.95);
      vec2 slabG = vec2(vWorldPos.x * 0.75 + mod(pRow, 2.0) * 0.5, vWorldPos.z * 0.95);
      vec2 slabF = fract(slabG);
      float slabJoint = min(min(slabF.x, 1.0 - slabF.x) * 0.75, min(slabF.y, 1.0 - slabF.y));
      float slabLine = 1.0 - smoothstep(0.03, 0.11, slabJoint);
      float slabTone = 0.86 + 0.24 * fract(sin(dot(floor(slabG), vec2(12.9898, 78.233))) * 43758.5453);
      vec3 calmPave = vec3(0.38, 0.33, 0.26) * slabTone * vTint * 1.05;
      albedo = mix(calmPave, vec3(0.18, 0.14, 0.11), slabLine * 0.62);
    } else {
      float courseY = wallProjUv.y * 7.8;
      float rowIdx = floor(courseY);
      float courseX = wallProjUv.x * 3.8 + mod(rowIdx, 2.0) * 0.5;
      vec2 blkId = vec2(floor(courseX), rowIdx);
      float fx = fract(courseX);
      float fy = fract(courseY);
      float mortarDist = min(min(fx, 1.0 - fx) * 0.55, min(fy, 1.0 - fy));
      float mortar = 1.0 - smoothstep(0.05, 0.17, mortarDist);
      float blkRand = fract(sin(dot(blkId, vec2(127.1, 311.7))) * 43758.5453);
      vec3 ashlarCol = vec3(0.35, 0.29, 0.21) * (0.72 + 0.52 * blkRand) * vTint * 1.04;
      ashlarCol = mix(ashlarCol, vec3(0.14, 0.10, 0.07), mortar * 0.85);
      ashlarCol *= baseDamp;
      // Strong dark coping undercut AO + bright sunlit carved limestone top coping course
      float copingShadow = exp(-pow((vUv.y - 0.77) * 16.0, 2.0));
      ashlarCol *= mix(vec3(1.0), vec3(0.42, 0.33, 0.26), copingShadow * 0.78);
      float topCap = smoothstep(0.86, 0.98, vUv.y);
      ashlarCol = mix(ashlarCol, vec3(0.56, 0.50, 0.40), topCap * 0.65);
      albedo = ashlarCol;
    }
  }
  vec3 nMap = texture2D(tStoneNrm, stoneUv).rgb;
  vec3 N = perturbNormal(baseN, vWorldPos, stoneUv, nMap, uDiorama > 0.5 ? (abs(baseN.y) > 0.65 ? 0.16 : 0.42) : (uMountainWall > 0.5 ? 0.68 : 0.85));

  vec3 shaded = atelierShade(N, albedo, sunVis, V, 0.12, 0.22);
  shaded = atelierHaze(shaded, vWorldPos, cameraPosition);

  gl_FragColor = vec4(shaded, 1.0);
  #include <colorspace_fragment>
}
`,
  })
}

/** Sculpted fractured ochre road-cut & headland cliff rock shader (or silver-rose Montserrat conglomerate) */
export function makeCliffRockMaterial(
  atlas: PaintedAtlas,
  shared: AtelierSharedUniforms,
  montserratRock = false,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: true,
    vertexColors: true,
    uniforms: mergeAtelierUniforms(shared, {
      tCliff: { value: montserratRock ? atlas.montserratCliffTex : atlas.cliffTex },
      tCliffNrm: { value: montserratRock ? atlas.montserratCliffNrm : atlas.cliffNrm },
      uMontserratRock: { value: montserratRock ? 1.0 : 0.0 },
    }),
    vertexShader: /* glsl */ `
${ATELIER_VERT_HEAD}

varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vTint;

void main() {
  vTint = vec3(1.0);
  #ifdef USE_COLOR
    vTint *= color;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vTint *= instanceColor;
  #endif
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

uniform sampler2D tCliff;
uniform sampler2D tCliffNrm;
uniform float uMontserratRock;

varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vTint;

void main() {
  vec3 baseN = normalize(vWorldNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float sunVis = sampleSunVisibility();

  vec3 blend = pow(abs(baseN), vec3(3.0));
  blend /= max(0.001, blend.x + blend.y + blend.z);
  vec2 ux = vWorldPos.zy * vec2(0.06, 0.085);
  vec2 uy = vWorldPos.xz * 0.07;
  vec2 uz = vWorldPos.xy * vec2(0.06, 0.085);
  vec3 texRgb = texture2D(tCliff, ux).rgb * blend.x + texture2D(tCliff, uy).rgb * blend.y + texture2D(tCliff, uz).rgb * blend.z;
  vec3 nMap = texture2D(tCliffNrm, ux).rgb * blend.x + texture2D(tCliffNrm, uy).rgb * blend.y + texture2D(tCliffNrm, uz).rgb * blend.z;

  float camDist = length(vWorldPos - cameraPosition);
  float nearDetail = max(0.45, 1.0 - smoothstep(450.0, 2800.0, camDist));

  vec3 albedo = texRgb * vTint;
  if (uMontserratRock > 0.5) {
    // Rich hand-painted Ghibli Catalan conglomerate cliff sampling (distance-attenuated grain, zero cobble wallpaper)
    vec2 uxG = vWorldPos.zy * vec2(0.038, 0.052);
    vec2 uyG = vWorldPos.xz * 0.044;
    vec2 uzG = vWorldPos.xy * vec2(0.038, 0.052);
    vec3 texGrain = texture2D(tCliff, uxG).rgb * blend.x + texture2D(tCliff, uyG).rgb * blend.y + texture2D(tCliff, uzG).rgb * blend.z;
    vec3 nGrain = texture2D(tCliffNrm, uxG).rgb * blend.x + texture2D(tCliffNrm, uyG).rgb * blend.y + texture2D(tCliffNrm, uzG).rgb * blend.z;

    vec2 uxM = vWorldPos.zy * vec2(0.0105, 0.0145);
    vec2 uyM = vWorldPos.xz * 0.012;
    vec2 uzM = vWorldPos.xy * vec2(0.0105, 0.0145);
    vec3 texMacro = texture2D(tCliff, uxM).rgb * blend.x + texture2D(tCliff, uyM).rgb * blend.y + texture2D(tCliff, uzM).rgb * blend.z;
    vec3 nMacro = texture2D(tCliffNrm, uxM).rgb * blend.x + texture2D(tCliffNrm, uyM).rgb * blend.y + texture2D(tCliffNrm, uzM).rgb * blend.z;

    vec3 gouacheBase = mix(texMacro, texGrain, 0.38 * nearDetail);
    vec3 paintedStone = mix(vec3(0.80, 0.72, 0.67), gouacheBase, 0.35 + 0.50 * nearDetail);
    nMap = mix(nMacro, nGrain, 0.50 * nearDetail);

    float macroLum = dot(texMacro, vec3(0.30, 0.59, 0.11));
    float grainLum = dot(texGrain, vec3(0.30, 0.59, 0.11));

    // Aperiodic warped conglomerate bedding & dark vertical joint fissures (zero periodic candy stripes!)
    float warp = sin(vWorldPos.x * 0.0075 + vWorldPos.z * 0.0068) * 11.5 + sin(vWorldPos.x * 0.021 - vWorldPos.z * 0.017) * 3.8;
    float strataY = vWorldPos.y + warp;
    float bedWave = sin(strataY * 0.019 + sin(strataY * 0.043 + vWorldPos.z * 0.008) * 1.4);
    float shelfSeam = smoothstep(0.76, 0.98, abs(bedWave)) * 0.42;
    float vertFissure = smoothstep(0.40, 0.18, grainLum) * 0.32;
    float strataDistFade = max(0.38, 1.0 - smoothstep(1400.0, 3600.0, camDist));
    float majorCrack = clamp(shelfSeam + vertFissure, 0.0, 0.62) * strataDistFade;
    float overhang = smoothstep(-0.02, -0.38, baseN.y);
    float rainWash = smoothstep(0.72, 0.98, 0.5 + 0.5 * sin(vWorldPos.x * 0.085 - vWorldPos.z * 0.072 + macroLum * 1.6)) * 0.07;

    // Warm rose-peach sunlit faces vs cool periwinkle-lavender shadowed planes (oriented by sun direction!)
    vec3 warmAccent = vec3(1.12, 0.94, 0.83);
    vec3 slateAccent = vec3(0.80, 0.84, 0.99);
    float warmBias = clamp(smoothstep(-0.10, 0.65, dot(baseN, uSunDir)) * 0.58 + macroLum * 0.42, 0.0, 1.0);
    vec3 stone = paintedStone * mix(slateAccent, warmAccent, warmBias) * vTint * 1.04;

    vec3 creviceDark = uDiorama < 0.5 ? vec3(0.28, 0.31, 0.48) : vec3(0.32, 0.37, 0.53);
    float seam = clamp(majorCrack * (uDiorama < 0.5 ? 0.62 : 0.48) + rainWash + overhang * 0.34, 0.0, 0.70);
    albedo = mix(stone, creviceDark, seam);

    // Lush Mediterranean holm-oak & Aleppo pine shrubs gripping horizontal rock feixes shelves cleanly
    float canopyPatch = smoothstep(0.18, 0.68, 0.5 + 0.5 * sin(vWorldPos.x * 0.042 + vWorldPos.z * 0.035 + macroLum * 3.1));
    float feixesBand = smoothstep(0.32, 0.78, 0.5 + 0.5 * sin(strataY * 0.026 + macroLum * 1.2));
    float shelfGreen = smoothstep(0.46 - 0.08 * canopyPatch, 0.76, baseN.y) * (1.0 - smoothstep(815.0, 945.0, vWorldPos.y)) * (0.42 + 0.58 * max(canopyPatch, feixesBand * 0.72));
    vec3 deepHolm = vec3(0.12, 0.23, 0.13);
    vec3 sunlitHolm = vec3(0.33, 0.49, 0.21);
    vec3 shelfVeg = mix(deepHolm, sunlitHolm, smoothstep(0.32, 0.72, grainLum));
    albedo = mix(albedo, shelfVeg, shelfGreen * 0.92);
    sunVis *= atelierCloudShadow(vWorldPos);
  } else {
    if (uDiorama < 0.5) {
      // Painterly warm golden-ochre limestone strata keeping crisp rock brushwork (warmer shadow avoids grey skirts!)
      float texLum = dot(texRgb, vec3(0.30, 0.59, 0.11));
      float rWarp = sin(vWorldPos.x * 0.09 + vWorldPos.z * 0.08) * 1.8;
      float crack = smoothstep(0.82, 0.97, abs(sin((vWorldPos.y + rWarp) * 0.75))) * 0.45
                  + smoothstep(0.85, 0.98, abs(cos((vWorldPos.x - vWorldPos.z) * 0.48))) * 0.34;
      float sunFace = smoothstep(-0.15, 0.55, dot(baseN, uSunDir));
      vec3 animeSand = mix(vec3(0.70, 0.54, 0.36), vec3(0.95, 0.79, 0.51), sunFace) * (0.78 + 0.42 * texLum);
      albedo = mix(animeSand * vTint, vec3(0.30, 0.22, 0.18), clamp(crack, 0.0, 0.52));
      // Coastal white chalk cliffs (Normandy Étretat): crisp warm ivory chalk with faint horizontal flint seams
      float chalkMask = smoothstep(0.84, 0.93, vTint.r) * smoothstep(0.74, 0.86, vTint.b);
      if (chalkMask > 0.01) {
        vec3 chalkIvory = mix(vec3(0.84, 0.83, 0.79), vec3(0.98, 0.97, 0.93), sunFace * 0.72 + texLum * 0.28);
        float flintSeam = smoothstep(0.92, 0.985, abs(sin((vWorldPos.y + rWarp * 0.4) * 0.52))) * 0.32;
        chalkIvory = mix(chalkIvory, vec3(0.32, 0.34, 0.37), flintSeam);
        albedo = mix(albedo, chalkIvory, chalkMask * 0.94);
      }
    }
    // Warm moss/thyme turf cap on flat upper rock shelves (Costa Brava)
    vec3 mossCap = uDiorama < 0.5 ? vec3(0.46, 0.72, 0.28) : vec3(0.45, 0.62, 0.30);
    float capMask = smoothstep(0.66, 0.88, baseN.y) * 0.72;
    albedo = mix(albedo, mossCap, capMask);
  }

  float nrmStrength = uDiorama > 0.5 ? 0.26 : (uMontserratRock > 0.5 ? mix(0.18, 0.48, nearDetail) : 0.46);
  vec3 N = perturbNormal(baseN, vWorldPos, uy, nMap, nrmStrength);
  if (uDiorama > 0.5) {
    // Sculpted faceted clay limestone cliffs (kills stretched photo-rock noise on road cuts!)
    vec3 flatN = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)) + vec3(0.0, 1e-6, 0.0));
    N = normalize(mix(N, flatN, 0.78));
    float cLum = dot(albedo, vec3(0.299, 0.587, 0.114));
    float clayStrata = 0.92 + 0.14 * sin(vWorldPos.y * 0.55 + sin(vWorldPos.x * 0.15) * 1.4);
    vec3 clayCliff = vec3(0.62, 0.53, 0.42) * mix(0.78, 1.18, clamp(cLum * 1.25, 0.25, 1.0)) * clayStrata;
    albedo = mix(albedo, clayCliff * vTint, 0.74);
  }
  vec3 shaded = atelierShade(N, albedo, sunVis, V, 0.12, 0.28);
  shaded = atelierHaze(shaded, vWorldPos, cameraPosition);

  gl_FragColor = vec4(shaded, 1.0);
  #include <colorspace_fragment>
}
`,
  })
}

/** Sun-bleached dove-taupe coastal or weathered mountain stone-aggregate tarmac with fwidth-AA markings */
export function makeRoadMaterial(
  atlas: PaintedAtlas,
  shared: AtelierSharedUniforms,
  mountainMode = false,
  roadStyle: 'asphalt' | 'cobble' | 'boulevard' = 'asphalt',
): THREE.ShaderMaterial {
  const roadStyleCode = roadStyle === 'cobble' ? 1.0 : roadStyle === 'boulevard' ? 2.0 : 0.0
  return new THREE.ShaderMaterial({
    lights: true,
    uniforms: mergeAtelierUniforms(shared, {
      tAsphalt: { value: atlas.asphaltTex },
      tAsphaltNrm: { value: atlas.asphaltNrm },
      uMountainRoad: { value: mountainMode ? 1.0 : 0.0 },
      uRoadStyle: { value: roadStyleCode },
      uNoSnow: { value: 1.0 },
    }),
    vertexShader: /* glsl */ `
${ATELIER_VERT_HEAD}

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;

void main() {
  vUv = uv;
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

uniform sampler2D tAsphalt;
uniform sampler2D tAsphaltNrm;
uniform float uMountainRoad;
uniform float uRoadStyle;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;

void main() {
  vec3 baseN = normalize(vWorldNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float sunVis = sampleSunVisibility();

  vec2 roadUv = vec2(vUv.x, vUv.y * 0.85);
  float roadBrush = 0.96 + 0.08 * sin(vWorldPos.x * 0.055 + vWorldPos.z * 0.048);
  vec3 roadTint = uMountainRoad > 0.5 ? vec3(0.95, 0.92, 0.84) : vec3(1.06, 1.01, 0.92);
  vec3 roadTex = texture2D(tAsphalt, roadUv).rgb * roadTint * roadBrush;
  float camDist = length(vWorldPos - cameraPosition);
  float cobbleAa = 1.0 - smoothstep(uRoadStyle < 1.5 ? 24.0 : 12.0, uRoadStyle < 1.5 ? 76.0 : 42.0, camDist);
  vec3 paveNormOff = vec3(0.0);
  if (uRoadStyle > 0.5 && uRoadStyle < 1.5) {
    // Authentic ~17x20 cm Northern France granite pavé setts with analytical fwidth filtering (zero moiré!)
    vec2 settG = vec2(vUv.x * 46.0, vUv.y * 54.0);
    float rowOff = mod(floor(settG.y), 2.0) * 0.5;
    vec2 cell = vec2(settG.x + rowOff, settG.y);
    vec2 cf = fract(cell);
    vec2 fw = max(fwidth(cell), vec2(0.015));
    float fadeGrout = 1.0 - smoothstep(0.28, 0.72, max(fw.x, fw.y));
    float stoneGapX = smoothstep(0.08 - fw.x * 0.35, 0.16 + fw.x * 0.35, min(cf.x, 1.0 - cf.x));
    float stoneGapY = smoothstep(0.09 - fw.y * 0.35, 0.18 + fw.y * 0.35, min(cf.y, 1.0 - cf.y));
    float stoneGap = mix(0.84, stoneGapX * stoneGapY, fadeGrout);
    float stoneJitter = fract(sin(dot(floor(cell), vec2(127.1, 311.7))) * 43758.5453);
    float warmTint = fract(sin(dot(floor(cell), vec2(43.7, 197.3))) * 18421.3);
    float bevel = 0.88 + 0.18 * smoothstep(0.0, 0.5, min(cf.x, 1.0 - cf.x)) * smoothstep(0.0, 0.5, min(cf.y, 1.0 - cf.y));
    vec3 settBase = mix(vec3(0.32, 0.31, 0.30), vec3(0.54, 0.50, 0.45), stoneJitter);
    vec3 settCol = mix(settBase, vec3(0.46, 0.41, 0.36), warmTint * 0.36) * bevel;
    vec3 nearPave = mix(vec3(0.18, 0.17, 0.15), settCol, stoneGap);
    float rut = exp(-pow((vUv.x - 0.27) * 14.0, 2.0)) + exp(-pow((vUv.x - 0.73) * 14.0, 2.0));
    float edgeDirt = smoothstep(0.13, 0.03, min(vUv.x, 1.0 - vUv.x));
    nearPave = mix(nearPave, vec3(0.36, 0.34, 0.26), rut * 0.22);
    nearPave = mix(nearPave, vec3(0.30, 0.38, 0.20), edgeDirt * 0.48);
    vec3 farPave = vec3(0.39, 0.37, 0.35) * (0.92 + 0.14 * roadTex.r);
    roadTex = mix(farPave, nearPave, cobbleAa);
    paveNormOff = vec3((cf.x - 0.5) * 0.30, 0.0, (cf.y - 0.5) * 0.30) * fadeGrout * cobbleAa * stoneGap;
  } else if (uRoadStyle >= 1.5) {
    // Parisian Champs-Élysées porphyry & cool granite grand boulevard setts with fwidth AA
    vec2 settG = vec2(vUv.x * 54.0, vUv.y * 60.0);
    float rowOff = mod(floor(settG.y), 2.0) * 0.5;
    vec2 cell = vec2(settG.x + rowOff, settG.y);
    vec2 cf = fract(cell);
    vec2 fw = max(fwidth(cell), vec2(0.015));
    float fadeGrout = 1.0 - smoothstep(0.28, 0.72, max(fw.x, fw.y));
    float stoneGap = mix(0.86, smoothstep(0.08, 0.20, min(cf.x, 1.0 - cf.x)) * smoothstep(0.09, 0.22, min(cf.y, 1.0 - cf.y)), fadeGrout);
    float stoneJitter = fract(sin(dot(floor(cell), vec2(91.7, 263.3))) * 29431.71);
    float bevel = 0.89 + 0.16 * smoothstep(0.0, 0.5, min(cf.x, 1.0 - cf.x)) * smoothstep(0.0, 0.5, min(cf.y, 1.0 - cf.y));
    vec3 parisStone = mix(vec3(0.35, 0.36, 0.39), vec3(0.49, 0.49, 0.51), stoneJitter) * bevel;
    vec3 nearSetts = mix(vec3(0.21, 0.21, 0.23), parisStone, stoneGap);
    vec3 farSetts = vec3(0.41, 0.41, 0.44) * (0.94 + 0.10 * roadTex.r);
    roadTex = mix(farSetts, nearSetts, cobbleAa);
    paveNormOff = vec3((cf.x - 0.5) * 0.22, 0.0, (cf.y - 0.5) * 0.22) * fadeGrout * cobbleAa * stoneGap;
  }
  if (uMountainRoad > 0.5 && uRoadStyle < 0.5) {
    float trackWear = exp(-pow((vUv.x - 0.30) * 14.0, 2.0)) + exp(-pow((vUv.x - 0.70) * 14.0, 2.0));
    roadTex *= 1.0 - 0.055 * trackWear;
  }
  vec3 roadMapN = texture2D(tAsphaltNrm, roadUv).rgb;

  float aa = max(0.002, fwidth(vUv.x) * 1.45);
  float distC = abs(vUv.x - 0.5);
  float dash = smoothstep(0.08, 0.14, fract(vUv.y * 0.72)) * (1.0 - smoothstep(0.56, 0.62, fract(vUv.y * 0.72)));
  float centerStripe = (1.0 - smoothstep(0.011, 0.011 + aa, distC)) * dash;
  float edgeStripe = (1.0 - smoothstep(0.008, 0.008 + aa, abs(vUv.x - 0.08))) + (1.0 - smoothstep(0.008, 0.008 + aa, abs(vUv.x - 0.92)));
  float isPave = (uRoadStyle > 0.5 && uRoadStyle < 1.5) ? 1.0 : 0.0;
  float stripeMask = clamp(
    (centerStripe * (uDiorama > 0.5 ? 0.88 : (uMountainRoad > 0.5 ? 0.36 : 0.85)) +
    edgeStripe * (uDiorama > 0.5 ? 0.86 : (uMountainRoad > 0.5 ? 0.14 : 0.85))) * (1.0 - isPave * 0.94),
    0.0,
    1.0
  );

  float curbEdge = uDiorama > 0.5 ? 0.044 : (uMountainRoad > 0.5 ? 0.020 : 0.042);
  float curbBand = (1.0 - smoothstep(curbEdge, curbEdge + aa, vUv.x)) + smoothstep(1.0 - curbEdge - aa, 1.0 - curbEdge, vUv.x);
  vec3 curbCol = uRoadStyle >= 1.5 ? vec3(0.92, 0.82, 0.54) : (uRoadStyle > 0.5 ? vec3(0.60, 0.55, 0.46) : (uMountainRoad > 0.5 ? vec3(0.68, 0.65, 0.56) : vec3(0.84, 0.78, 0.67)));
  vec3 stripeCol = uRoadStyle >= 1.5 ? vec3(0.98, 0.94, 0.82) : (uMountainRoad > 0.5 ? vec3(0.88, 0.85, 0.77) : vec3(0.95, 0.94, 0.89));
  if (uDiorama > 0.5) {
    // True linear-space charcoal-slate miniature tarmac (~#464a50 sRGB!) + bold white stripes + warm cut-stone kerbs + gutter AO
    roadTex = vec3(0.072, 0.076, 0.084) * (0.94 + 0.10 * roadTex.r);
    curbCol = vec3(0.74, 0.67, 0.55);
    stripeCol = vec3(0.88, 0.87, 0.82);
  }
  if (uRoadStyle < 0.5 && uDiorama < 0.5) {
    float roadPatch = fract(sin(dot(floor(vUv * vec2(19.0, 1.65)), vec2(127.1, 311.7))) * 43758.5453);
    roadTex *= vec3(0.55, 0.54, 0.74) * (0.96 + 0.08 * roadPatch);
  }
  vec3 albedo = mix(roadTex, stripeCol, stripeMask);
  albedo = mix(albedo, curbCol, clamp(curbBand, 0.0, 1.0));
  if (uDiorama > 0.5) {
    float gutterPos = curbEdge + 0.020;
    float kerbAo = exp(-pow((vUv.x - gutterPos) * 42.0, 2.0)) + exp(-pow(((1.0 - vUv.x) - gutterPos) * 42.0, 2.0));
    albedo *= mix(vec3(1.0), vec3(0.26, 0.21, 0.18), clamp(kerbAo, 0.0, 1.0) * 0.85);
  }

  vec3 N = normalize(perturbNormal(baseN, vWorldPos, roadUv, roadMapN, uDiorama > 0.5 ? 0.12 : 0.26) + paveNormOff);
  sunVis *= atelierCloudShadow(vWorldPos);
  // Rain soaks the asphalt darker before it mirrors the sky
  albedo *= mix(1.0, 0.58, uWet);
  vec3 shaded = atelierShade(N, albedo, sunVis, V, 0.14, 0.12);
  if (uDiorama < 0.5) {
    // Crisp luminous cobalt-periwinkle cast shadows across warm sun-bleached road asphalt
    shaded = mix(shaded * vec3(0.58, 0.70, 1.06), shaded, mix(0.28, 1.0, smoothstep(0.22, 0.78, sunVis)));
  }
  float wetFres = pow(1.0 - max(dot(baseN, V), 0.0), 3.0);
  shaded = mix(shaded, mix(uSkyMid, uFogCol, 0.5), clamp(wetFres * 0.8 + 0.06, 0.0, 1.0) * uWet * 0.62);
  shaded = atelierHaze(shaded, vWorldPos, cameraPosition);

  gl_FragColor = vec4(shaded, 1.0);
  #include <colorspace_fragment>
}
`,
  })
}

/** Crisp Ghibli-shaded solid material for 3D shutters, recessed glass, balconies, boats, masts & guardrails */
export function makePaintedSolidMaterial(shared: AtelierSharedUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: true,
    vertexColors: true,
    uniforms: mergeAtelierUniforms(shared, {}),
    vertexShader: /* glsl */ `
${ATELIER_VERT_HEAD}

varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vTint;

void main() {
  vTint = vec3(1.0);
  #ifdef USE_COLOR
    vTint *= color;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vTint *= instanceColor;
  #endif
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

varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vTint;

void main() {
  vec3 N = normalize(vWorldNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float sunVis = sampleSunVisibility();

  vec3 shaded = atelierShade(N, vTint, sunVis, V, 0.14, 0.35);

  // Subtle crisp sunlit specular glint on polished boat hulls, window glass & guardrails (stronger glazed-wood sheen in Diorama)
  vec3 H = normalize(uSunDir + V);
  float spec = pow(max(dot(N, H), 0.0), uDiorama > 0.5 ? 24.0 : 32.0) * sunVis;
  shaded += uSunCol * spec * (uDiorama > 0.5 ? 0.34 : 0.24);

  // Sky-glaze Fresnel for dark reflective window panes (cool deep blue-slate colors)
  float isDarkGlass = smoothstep(0.16, 0.04, dot(vTint, vec3(0.333))) * step(vTint.b, 0.36);
  float glassFresnel = pow(1.0 - max(dot(N, V), 0.0), 2.5) * isDarkGlass;
  shaded = mix(shaded, mix(uSkyMid, uSkyBot, 0.35), glassFresnel * 0.55);

  shaded = atelierHaze(shaded, vWorldPos, cameraPosition);
  gl_FragColor = vec4(shaded, 1.0);
  #include <colorspace_fragment>
}
`,
  })
}

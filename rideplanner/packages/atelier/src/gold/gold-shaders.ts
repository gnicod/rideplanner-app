import * as THREE from 'three'

export interface GoldSharedUniforms {
  uSunDir: { value: THREE.Vector3 }
  uSunCol: { value: THREE.Color }
  uShadowTint: { value: THREE.Color }
  uBounceCol: { value: THREE.Color }
  uFogCol: { value: THREE.Color }
  uSkyTop: { value: THREE.Color }
  uSkyHorizon: { value: THREE.Color }
  uTime: { value: number }
  uWindDir: { value: THREE.Vector2 }
  uDiorama: { value: number }
  /** Weather & season (setWeather / setSeason) */
  uOvercast: { value: number }
  uFogDensity: { value: number }
  uWet: { value: number }
  uAutumn: { value: number }
  uSpring: { value: number }
  uSnowCover: { value: number }
}

export function createGoldSharedUniforms(): GoldSharedUniforms {
  return {
    uSunDir: { value: new THREE.Vector3(-0.52, 0.42, -0.74).normalize() },
    uSunCol: { value: new THREE.Color('#ffe6a8') },
    uShadowTint: { value: new THREE.Color('#5876a3') },
    uBounceCol: { value: new THREE.Color('#d9b882') },
    uFogCol: { value: new THREE.Color('#9fc9e8') },
    uSkyTop: { value: new THREE.Color('#2c76c2') },
    uSkyHorizon: { value: new THREE.Color('#cde6f6') },
    uTime: { value: 0 },
    uWindDir: { value: new THREE.Vector2(0.76, 0.65).normalize() },
    uDiorama: { value: 0 },
    uOvercast: { value: 0 },
    uFogDensity: { value: 0 },
    uWet: { value: 0 },
    uAutumn: { value: 0 },
    uSpring: { value: 0 },
    uSnowCover: { value: 0 },
  }
}

function mergeGoldUniforms<T extends Record<string, THREE.IUniform>>(
  shared: GoldSharedUniforms,
  extra: T,
): Record<string, THREE.IUniform> {
  const merged = THREE.UniformsUtils.merge([THREE.UniformsLib.lights, extra])
  Object.assign(merged, shared)
  return merged
}

export const GOLD_VERT_HEAD = /* glsl */ `
#include <common>
#include <shadowmap_pars_vertex>
`

export const GOLD_WORLD_XFORM = /* glsl */ `
vec4 goldLocalPos = vec4(localPos, 1.0);
vec3 goldLocalNorm = localNorm;
#ifdef USE_INSTANCING
  goldLocalPos = instanceMatrix * goldLocalPos;
  goldLocalNorm = mat3(instanceMatrix) * goldLocalNorm;
#endif
vec4 worldPosition = modelMatrix * goldLocalPos;
vec3 worldNormal = normalize(mat3(modelMatrix) * goldLocalNorm);
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * (worldPosition + vec4(worldNormal * directionalLightShadows[0].shadowNormalBias, 0.0));
#endif
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 1
  vDirectionalShadowCoord[1] = directionalShadowMatrix[1] * (worldPosition + vec4(worldNormal * directionalLightShadows[1].shadowNormalBias, 0.0));
#endif
`

export const GOLD_FRAG_HEAD = /* glsl */ `
#include <common>
#include <packing>
#include <shadowmap_pars_fragment>

uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uShadowTint;
uniform vec3 uBounceCol;
uniform vec3 uFogCol;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform float uTime;
uniform float uDiorama;
uniform sampler2D tCloudShadow;
uniform float uOvercast;
uniform float uFogDensity;
uniform float uWet;
uniform float uAutumn;
uniform float uSpring;
uniform float uSnowCover;
// Material-local: 1 keeps snow off (roads)
uniform float uNoSnow;

vec3 goldSeasonFoliage(vec3 a) {
  float l = dot(a, vec3(0.299, 0.587, 0.114));
  vec3 autumnCol = mix(vec3(0.66, 0.24, 0.07), vec3(0.98, 0.64, 0.18), smoothstep(0.10, 0.42, l)) * (0.55 + 0.9 * l);
  a = mix(a, autumnCol, uAutumn * 0.82);
  a = mix(a, a * vec3(1.04, 1.15, 0.90) + vec3(0.015, 0.03, 0.0), uSpring * 0.6);
  a = mix(a, vec3(l) * vec3(0.72, 0.76, 0.74), uSnowCover * 0.45);
  return a;
}

vec3 goldSeasonGround(vec3 a) {
  float l = dot(a, vec3(0.299, 0.587, 0.114));
  vec3 dry = vec3(l) * vec3(1.34, 1.06, 0.58);
  a = mix(a, dry, uAutumn * 0.55);
  a = mix(a, a * vec3(1.02, 1.12, 0.90), uSpring * 0.45);
  return a;
}

// Real HDR: the sun is ~2x brighter than shade so AgX & bloom get genuine highlight range
const float GOLD_SUN_HDR = 2.1;
const float GOLD_SKY_HDR = 1.65;

float sampleGoldCsm(float camDist) {
  float vis0 = 1.0;
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 1
    // Only sample the cascade(s) this pixel needs (18 PCF taps -> 9 on almost every pixel)
    if (camDist > 195.0) return 1.0;
    if (camDist < 31.0) {
      DirectionalLightShadow ds0 = directionalLightShadows[0];
      vis0 = getShadow(directionalShadowMap[0], ds0.shadowMapSize, ds0.shadowIntensity, ds0.shadowBias, ds0.shadowRadius, vDirectionalShadowCoord[0]);
      if (camDist < 23.0) return vis0;
    }
    DirectionalLightShadow ds1 = directionalLightShadows[1];
    float vis1 = getShadow(directionalShadowMap[1], ds1.shadowMapSize, ds1.shadowIntensity, ds1.shadowBias, ds1.shadowRadius, vDirectionalShadowCoord[1]);
    float blend = smoothstep(23.0, 31.0, camDist);
    float farFade = smoothstep(145.0, 195.0, camDist);
    return mix(mix(vis0, vis1, blend), 1.0, farFade);
  #elif defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    DirectionalLightShadow ds0 = directionalLightShadows[0];
    vis0 = getShadow(directionalShadowMap[0], ds0.shadowMapSize, ds0.shadowIntensity, ds0.shadowBias, ds0.shadowRadius, vDirectionalShadowCoord[0]);
    return mix(vis0, 1.0, smoothstep(24.0, 32.0, camDist));
  #else
    return vis0;
  #endif
}

float sampleCloudShadow(vec3 worldPos) {
  vec2 cuv = worldPos.xz * 0.00058 + vec2(uTime * 0.0036, -uTime * 0.0021);
  float c = texture2D(tCloudShadow, cuv).r;
  return mix(mix(0.62, 1.0, c), 1.0, uOvercast);
}

vec3 perturbNormal(vec3 N, vec3 worldPos, vec2 uv, vec3 mapRgb, float strength) {
  vec3 nTex = mapRgb * 2.0 - 1.0;
  nTex.xy *= strength;
  nTex = normalize(nTex);
  vec3 dp1 = dFdx(worldPos);
  vec3 dp2 = dFdy(worldPos);
  vec2 duv1 = dFdx(uv);
  vec2 duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, N);
  vec3 dp1perp = cross(N, dp1);
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float maxLen = max(dot(T, T), dot(B, B));
  if (maxLen < 1e-8) return N;
  float invMax = inversesqrt(maxLen);
  return normalize(T * (nTex.x * invMax) + B * (nTex.y * invMax) + N * nTex.z);
}

// BotW soft stylized cel lighting: cool indigo sky shadow, warm afternoon bounce, sun-gated Fresnel rim
vec3 botwShadeBase(vec3 N, vec3 albedo, float sunVis, float skyAo, vec3 V, float wrapAmt, float rimAmt) {
  float ndl = dot(N, uSunDir);
  float lightTerm = smoothstep(-wrapAmt, wrapAmt + 0.24, ndl);
  // Cast shadows block the sun (only a whisper of wrap-around stays)
  float sunAmt = lightTerm * mix(0.06, 1.0, sunVis);

  vec3 sunlit = albedo * uSunCol * GOLD_SUN_HDR * (1.0 + 0.12 * smoothstep(0.32, 0.85, ndl) * sunVis);
  float skyLift = 0.55 + 0.45 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
  float groundBounce = clamp(-N.y * 0.45 + 0.45, 0.0, 1.0);
  // Luminous cerulean shade + warm ground bounce; AO applied once (no triple crushing)
  vec3 shadowCol = albedo * (uShadowTint * skyLift * 0.86 + uBounceCol * (0.24 * groundBounce)) * (0.55 + 0.45 * skyAo);

  vec3 col = mix(shadowCol, sunlit * mix(0.88, 1.0, skyAo), sunAmt);
  float fres = pow(1.0 - max(0.0, dot(N, V)), 3.2);
  float rimSide = smoothstep(-0.08, 0.65, dot(V, -uSunDir) * 0.45 + ndl * 0.65);
  col += uSunCol * fres * rimSide * rimAmt * (0.20 + 0.80 * sunVis) * 0.5;
  return col;
}

// Weather & season wrapper: snow on upward faces, flat grey sky light under overcast
vec3 botwShade(vec3 N, vec3 albedo, float sunVis, float skyAo, vec3 V, float wrapAmt, float rimAmt) {
  float snowK = uSnowCover * (1.0 - uNoSnow) * smoothstep(0.50, 0.86, N.y);
  vec3 a = mix(albedo, vec3(0.88, 0.91, 0.96), snowK);
  vec3 col = botwShadeBase(N, a, mix(sunVis, 1.0, uOvercast * 0.7), skyAo, V, wrapAmt, rimAmt * (1.0 - uOvercast * 0.8));
  float skyBounce = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 flatSky = a * mix(uFogCol, uSkyHorizon, 0.35) * (0.62 + 0.38 * skyBounce) * (0.7 + 0.3 * skyAo) * 1.55;
  return mix(col, flatSky, uOvercast * 0.78);
}

vec3 botwAerialPerspectiveBase(vec3 col, vec3 worldPos, vec3 camPos) {
  vec3 diff = worldPos - camPos;
  float d = length(diff);
  vec3 viewDir = diff / max(1e-4, d);
  // Exponential height-weighted air from the first ~60 m: Firewatch-style layers of depth
  float heightK = 0.45 + 0.55 * exp(-max(0.0, worldPos.y - 8.0) * 0.006);
  float aerial = clamp(1.0 - exp(-max(0.0, d - 90.0) * 0.00015 * heightK), 0.0, 0.6);
  float edgeMelt = smoothstep(4800.0, 11500.0, d);
  float sunMie = pow(max(0.0, dot(viewDir, normalize(uSunDir))), 6.0);
  vec3 coolAir = mix(uSkyHorizon, uFogCol, 0.4) * GOLD_SKY_HDR;
  vec3 warmAir = mix(coolAir, uSunCol * 1.7, 0.35);
  vec3 airCol = mix(coolAir, warmAir, sunMie * 0.6);
  vec3 outCol = mix(col, airCol, aerial);
  return mix(outCol, mix(uSkyHorizon, uSkyTop, clamp(viewDir.y * 1.4, 0.0, 1.0)) * GOLD_SKY_HDR, edgeMelt * 0.65);
}

vec3 botwAerialPerspective(vec3 col, vec3 worldPos, vec3 camPos) {
  vec3 c = botwAerialPerspectiveBase(col, worldPos, camPos);
  float wf = 1.0 - exp(-length(worldPos - camPos) * uFogDensity);
  return mix(c, uFogCol * 1.25, clamp(wf, 0.0, 1.0));
}

// World-space whiteout triplanar normal (no dFdx cotangent frame, so steep cliffs keep their relief)
vec3 triplanarNormal(sampler2D nrm, vec3 wp, vec3 n, float scale, float strength) {
  vec3 bw = pow(abs(n), vec3(4.0));
  bw /= max(1e-4, bw.x + bw.y + bw.z);
  vec3 tx = texture2D(nrm, wp.zy * scale).rgb * 2.0 - 1.0;
  vec3 ty = texture2D(nrm, wp.xz * scale).rgb * 2.0 - 1.0;
  vec3 tz = texture2D(nrm, wp.xy * scale).rgb * 2.0 - 1.0;
  tx.xy *= strength;
  ty.xy *= strength;
  tz.xy *= strength;
  tx = vec3(tx.xy + n.zy, abs(tx.z) * n.x);
  ty = vec3(ty.xy + n.xz, abs(ty.z) * n.y);
  tz = vec3(tz.xy + n.xy, abs(tz.z) * n.z);
  return normalize(tx.zyx * bw.x + ty.xzy * bw.y + tz.xyz * bw.z);
}
`

export function makeGoldTerrainMaterial(
  shared: GoldSharedUniforms,
  opts: {
    tGrass: THREE.Texture
    tGrassNrm: THREE.Texture
    tCliff: THREE.Texture
    tCliffNrm: THREE.Texture
    tRoad: THREE.Texture
    tSplat: THREE.Texture
    tBake: THREE.Texture
    tCloudShadow: THREE.Texture
    worldMin: number
    worldSpan: number
  },
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: true,
    uniforms: mergeGoldUniforms(shared, {
      tGrass: { value: opts.tGrass },
      tGrassNrm: { value: opts.tGrassNrm },
      tCliff: { value: opts.tCliff },
      tCliffNrm: { value: opts.tCliffNrm },
      tDirt: { value: opts.tRoad },
      tSplat: { value: opts.tSplat },
      tBake: { value: opts.tBake },
      tCloudShadow: { value: opts.tCloudShadow },
      uWorldMin: { value: opts.worldMin },
      uWorldSpan: { value: opts.worldSpan },
    }),
    vertexShader: /* glsl */ `
${GOLD_VERT_HEAD}
varying vec3 vWorldPos;
varying vec3 vWorldNorm;

void main() {
  vec3 localPos = position;
  vec3 localNorm = normal;
  ${GOLD_WORLD_XFORM}
  vWorldPos = worldPosition.xyz;
  vWorldNorm = worldNormal;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`,
    fragmentShader: /* glsl */ `
${GOLD_FRAG_HEAD}
uniform sampler2D tGrass;
uniform sampler2D tGrassNrm;
uniform sampler2D tCliff;
uniform sampler2D tCliffNrm;
uniform sampler2D tDirt;
uniform sampler2D tSplat;
uniform sampler2D tBake;
uniform float uWorldMin;
uniform float uWorldSpan;

varying vec3 vWorldPos;
varying vec3 vWorldNorm;

void main() {
  vec3 baseN = normalize(vWorldNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float camDist = length(cameraPosition - vWorldPos);

  vec2 terrainUv = clamp((vWorldPos.xz - uWorldMin) / uWorldSpan, 0.001, 0.999);
  vec4 splat = texture2D(tSplat, terrainUv);
  vec3 bake = texture2D(tBake, terrainUv).rgb; // R=SkyAO, G=SunOcc, B=Curvature

  // Multi-scale anti-tiling grass sampling
  vec2 gUvNear = vWorldPos.xz * 0.055;
  vec2 gUvFar = vWorldPos.xz * 0.014;
  vec3 grassNear = texture2D(tGrass, gUvNear).rgb;
  vec3 grassFar = texture2D(tGrass, gUvFar).rgb;
  float farMix = smoothstep(45.0, 260.0, camDist);
  vec3 grassAlb = goldSeasonGround(mix(grassNear, grassFar * vec3(0.95, 0.98, 0.94), farMix * 0.65) * vec3(1.05, 1.12, 0.88));

  // Warm ochre dirt / road-verge blend sampled from weathered shoulder tone of road_botw_albedo
  vec3 dirtAlb = texture2D(tDirt, vec2(0.04, vWorldPos.x * 0.06 + vWorldPos.z * 0.06)).rgb * vec3(1.04, 0.96, 0.84);

  // Triplanar limestone cliff rock sampling on steep gullies & headlands
  vec3 blendW = abs(baseN);
  blendW = pow(blendW, vec3(3.0));
  blendW /= max(1e-4, blendW.x + blendW.y + blendW.z);
  vec3 cXY = texture2D(tCliff, vWorldPos.xy * 0.042).rgb;
  vec3 cZY = texture2D(tCliff, vWorldPos.zy * 0.042).rgb;
  vec3 cXZ = texture2D(tCliff, vWorldPos.xz * 0.042).rgb;
  vec3 cliffAlb = cXY * blendW.z + cZY * blendW.x + cXZ * blendW.y;
  vec3 screeAlb = cliffAlb * vec3(0.92, 0.89, 0.85);

  // Crisp height-influenced 4-channel blend (grass / dirt / scree / cliff)
  float gH = dot(grassAlb, vec3(0.3, 0.5, 0.2)) * 0.35;
  float rH = dot(cliffAlb, vec3(0.3, 0.5, 0.2)) * 0.45;
  float wGrass = max(0.01, splat.r + gH * splat.r);
  float wDirt = max(0.0, splat.g * 1.15);
  float wScree = max(0.0, splat.b + rH * 0.4 * splat.b);
  float wCliff = max(0.0, splat.a * 1.35 + rH * splat.a);
  float wTot = wGrass + wDirt + wScree + wCliff;
  vec3 albedo = (grassAlb * wGrass + dirtAlb * wDirt + screeAlb * wScree + cliffAlb * wCliff) / max(0.01, wTot);

  // Curvature subtle highlight on eroded ridges & warm crevice tint inside valleys
  albedo *= 0.92 + 0.16 * bake.b;

  // Tangent-space normal blend between meadow brushwork and fractured limestone
  vec3 gNrmRgb = texture2D(tGrassNrm, gUvNear).rgb;
  float rockFrac = clamp((wCliff + wScree * 0.5) / max(0.01, wTot), 0.0, 1.0);
  vec3 gN = perturbNormal(baseN, vWorldPos, gUvNear, gNrmRgb, 0.30 * (1.0 - farMix * 0.6));
  vec3 cN = triplanarNormal(tCliffNrm, vWorldPos, baseN, 0.042, 0.85);
  vec3 N = normalize(mix(gN, cN, rockFrac));

  float csm = sampleGoldCsm(camDist);
  float longSun = mix(bake.g, 1.0, 0.25);
  float sunVis = min(csm, mix(1.0, longSun, smoothstep(55.0, 190.0, camDist))) * sampleCloudShadow(vWorldPos);

  vec3 col = botwShade(N, albedo, sunVis, bake.r, V, 0.18, 0.25 + rockFrac * 0.25);
  col = botwAerialPerspective(col, vWorldPos, cameraPosition);
  gl_FragColor = vec4(col, 1.0);
}
`,
  })
}

export function makeGoldTrimMaterial(
  shared: GoldSharedUniforms,
  tTrimAlbedo: THREE.Texture,
  tTrimNrm: THREE.Texture,
  tCloudShadow: THREE.Texture,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: true,
    vertexColors: true,
    uniforms: mergeGoldUniforms(shared, {
      tAlbedo: { value: tTrimAlbedo },
      tNormal: { value: tTrimNrm },
      tCloudShadow: { value: tCloudShadow },
    }),
    vertexShader: /* glsl */ `
${GOLD_VERT_HEAD}
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vAoCol;

void main() {
  vUv = uv;
  vAoCol = vec3(1.0);
  #ifdef USE_COLOR
    vAoCol *= color.rgb;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vAoCol *= instanceColor;
  #endif
  vec3 localPos = position;
  vec3 localNorm = normal;
  ${GOLD_WORLD_XFORM}
  vWorldPos = worldPosition.xyz;
  vWorldNorm = worldNormal;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`,
    fragmentShader: /* glsl */ `
${GOLD_FRAG_HEAD}
uniform sampler2D tAlbedo;
uniform sampler2D tNormal;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vAoCol;

void main() {
  vec3 baseN = normalize(vWorldNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float camDist = length(cameraPosition - vWorldPos);

  vec3 texAlb = texture2D(tAlbedo, vUv).rgb;
  vec3 texNrm = texture2D(tNormal, vUv).rgb;
  vec3 N = perturbNormal(baseN, vWorldPos, vUv, texNrm, 0.45 * (1.0 - smoothstep(40.0, 180.0, camDist)));

  // Baked vertex AO once (botwShade applies sky AO), keep sunlit faces crisp
  vec3 albedo = texAlb * mix(vec3(1.0), vAoCol, 0.55);
  float sunVis = sampleGoldCsm(camDist) * sampleCloudShadow(vWorldPos);
  float skyAo = clamp(dot(vAoCol, vec3(0.333)), 0.45, 1.0);
  vec3 col = botwShade(N, albedo, sunVis, skyAo, V, 0.16, 0.40);
  // Window glass (dark blue-grey vertex tint): sky reflection + a crisp sun glint
  float aoL = dot(vAoCol, vec3(0.333));
  float glass = step(aoL, 0.34) * step(vAoCol.r * 1.12, vAoCol.b);
  if (glass > 0.5) {
    vec3 R = reflect(-V, N);
    float fres = 0.08 + 0.72 * pow(1.0 - max(0.0, dot(N, V)), 4.0);
    vec3 skyR = mix(uSkyHorizon, uSkyTop, clamp(R.y * 1.5, 0.0, 1.0)) * GOLD_SKY_HDR * (1.0 - uOvercast * 0.4);
    col = mix(col * 0.7 + vec3(0.06, 0.035, 0.015), skyR, fres);
    col += uSunCol * pow(max(0.0, dot(R, uSunDir)), 160.0) * 6.0 * sunVis * (1.0 - uOvercast);
  }
  col = botwAerialPerspective(col, vWorldPos, cameraPosition);
  gl_FragColor = vec4(col, 1.0);
}
`,
  })
}

export function makeGoldRockMaterial(
  shared: GoldSharedUniforms,
  tCliffAlbedo: THREE.Texture,
  tCliffNrm: THREE.Texture,
  tCloudShadow: THREE.Texture,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: true,
    vertexColors: true,
    uniforms: mergeGoldUniforms(shared, {
      tAlbedo: { value: tCliffAlbedo },
      tNormal: { value: tCliffNrm },
      tCloudShadow: { value: tCloudShadow },
    }),
    vertexShader: /* glsl */ `
${GOLD_VERT_HEAD}
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec4 vCol;

void main() {
  vUv = uv;
  vCol = vec4(1.0, 1.0, 1.0, 0.0);
  #ifdef USE_COLOR
    vCol = color;
  #endif
  vec3 localPos = position;
  vec3 localNorm = normal;
  ${GOLD_WORLD_XFORM}
  vWorldPos = worldPosition.xyz;
  vWorldNorm = worldNormal;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`,
    fragmentShader: /* glsl */ `
${GOLD_FRAG_HEAD}
uniform sampler2D tAlbedo;
uniform sampler2D tNormal;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec4 vCol;

void main() {
  vec3 baseN = normalize(vWorldNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float camDist = length(cameraPosition - vWorldPos);

  vec3 blendW = pow(abs(baseN), vec3(3.0));
  blendW /= max(1e-4, blendW.x + blendW.y + blendW.z);
  vec2 uvX = vWorldPos.zy * 0.048;
  vec2 uvY = vWorldPos.xz * 0.048;
  vec2 uvZ = vWorldPos.xy * 0.048;
  vec3 rockAlb = texture2D(tAlbedo, uvX).rgb * blendW.x
    + texture2D(tAlbedo, uvY).rgb * blendW.y
    + texture2D(tAlbedo, uvZ).rgb * blendW.z;

  // Blend subtle olive moss onto upward-facing chiseled rock shelves (vCol.a)
  vec3 mossTint = vec3(0.42, 0.49, 0.29);
  vec3 albedo = mix(rockAlb * vCol.rgb, mossTint * vCol.rgb, clamp(vCol.a * 0.58, 0.0, 0.58));
  vec3 N = triplanarNormal(tNormal, vWorldPos, baseN, 0.048, 0.9);

  float sunVis = sampleGoldCsm(camDist) * sampleCloudShadow(vWorldPos);
  vec3 col = botwShade(N, albedo, sunVis, clamp(vCol.r, 0.52, 1.0), V, 0.24, 0.36);
  col = botwAerialPerspective(col, vWorldPos, cameraPosition);
  gl_FragColor = vec4(col, 1.0);
}
`,
  })
}

export function makeGoldHorizonMaterial(
  shared: GoldSharedUniforms,
  tGrass: THREE.Texture,
  tCliff: THREE.Texture,
  tCloudShadow: THREE.Texture,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: false,
    uniforms: {
      uSunDir: shared.uSunDir,
      uSunCol: shared.uSunCol,
      uShadowTint: shared.uShadowTint,
      uBounceCol: shared.uBounceCol,
      uFogCol: shared.uFogCol,
      uSkyTop: shared.uSkyTop,
      uSkyHorizon: shared.uSkyHorizon,
      uTime: shared.uTime,
      uDiorama: shared.uDiorama,
      uOvercast: shared.uOvercast,
      uFogDensity: shared.uFogDensity,
      uAutumn: shared.uAutumn,
      uSnowCover: shared.uSnowCover,
      tGrass: { value: tGrass },
      tCliff: { value: tCliff },
      tCloudShadow: { value: tCloudShadow },
    },
    vertexShader: /* glsl */ `
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNorm = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`,
    fragmentShader: /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uShadowTint;
uniform vec3 uBounceCol;
uniform vec3 uFogCol;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform sampler2D tGrass;
uniform sampler2D tCliff;
uniform float uOvercast;
uniform float uFogDensity;
uniform float uAutumn;
uniform float uSnowCover;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;

void main() {
  vec3 N = normalize(vWorldNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float rockMix = clamp((0.84 - N.y) * 3.0 + smoothstep(160.0, 320.0, vWorldPos.y) * 0.55, 0.0, 1.0);
  vec3 gCol = texture2D(tGrass, vWorldPos.xz * 0.008).rgb * vec3(1.02, 1.08, 0.88);
  gCol = mix(gCol, vec3(dot(gCol, vec3(0.299, 0.587, 0.114))) * vec3(1.34, 1.06, 0.58), uAutumn * 0.55);
  vec3 cCol = texture2D(tCliff, vWorldPos.xz * 0.012).rgb * vec3(0.95, 0.92, 0.88);
  vec3 albedo = mix(gCol, cCol, rockMix);
  // Winter: far ridges and peaks hold snow
  albedo = mix(albedo, vec3(0.90, 0.93, 0.97), uSnowCover * smoothstep(0.55, 0.85, N.y + smoothstep(90.0, 260.0, vWorldPos.y) * 0.3));

  float ndl = dot(N, normalize(uSunDir));
  float sunAmt = smoothstep(-0.22, 0.28, ndl) * (1.0 - uOvercast * 0.8);
  vec3 lit = albedo * uSunCol * 2.1 * (1.0 + 0.12 * max(0.0, ndl));
  vec3 shd = albedo * (uShadowTint * 0.85 + uBounceCol * 0.14);
  vec3 col = mix(shd, lit, sunAmt);
  col = mix(col, albedo * uFogCol * 1.1, uOvercast * 0.6);

  float d = length(vWorldPos - cameraPosition);
  float haze = smoothstep(900.0, 6200.0, d);
  vec3 mist = mix(uFogCol, uSkyHorizon, 0.55);
  col = mix(col, mist, clamp(0.28 + haze * 0.58, 0.0, 0.86));
  col = mix(col, uFogCol, clamp(1.0 - exp(-d * uFogDensity), 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}
`,
  })
}

/** Imported CC0 kit material: the model's own map/colour/vertex colour, re-lit with the Gold rig */
export function makeGoldImportedMaterial(
  shared: GoldSharedUniforms,
  opts: {
    map: THREE.Texture | null
    color: THREE.Color
    vertexColors: boolean
    foliage: boolean
    height: number
    tCloudShadow: THREE.Texture
  },
): THREE.ShaderMaterial {
  const defines: Record<string, string> = {}
  if (opts.map) defines.USE_IMPORT_MAP = ''
  if (opts.foliage) defines.IMPORT_FOLIAGE = ''
  return new THREE.ShaderMaterial({
    lights: true,
    vertexColors: opts.vertexColors,
    side: opts.foliage ? THREE.DoubleSide : THREE.FrontSide,
    defines,
    uniforms: mergeGoldUniforms(shared, {
      tMap: { value: opts.map },
      uBaseColor: { value: opts.color.clone() },
      uHeight: { value: opts.height },
      tCloudShadow: { value: opts.tCloudShadow },
    }),
    vertexShader: /* glsl */ `
${GOLD_VERT_HEAD}
uniform float uTime;
uniform vec2 uWindDir;
uniform float uHeight;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vTint;
varying float vLocalH;

void main() {
  vUv = uv;
  vTint = vec3(1.0);
  #ifdef USE_COLOR
    vTint = color.rgb;
  #endif
  vLocalH = clamp(position.y / max(0.1, uHeight), 0.0, 1.0);
  vec3 localPos = position;
  #ifdef IMPORT_FOLIAGE
    vec3 seed = position;
    #ifdef USE_INSTANCING
      seed = (instanceMatrix * vec4(position, 1.0)).xyz;
    #endif
    float sway = sin(uTime * 1.7 + seed.x * 0.21 + seed.z * 0.17) * 0.06 * smoothstep(0.25, 1.0, vLocalH) * uHeight * 0.12;
    localPos += vec3(uWindDir.x, 0.0, uWindDir.y) * sway;
  #endif
  vec3 localNorm = normal;
  ${GOLD_WORLD_XFORM}
  vWorldPos = worldPosition.xyz;
  vWorldNorm = worldNormal;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`,
    fragmentShader: /* glsl */ `
${GOLD_FRAG_HEAD}
uniform sampler2D tMap;
uniform vec3 uBaseColor;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vTint;
varying float vLocalH;

void main() {
  vec4 base = vec4(uBaseColor * vTint, 1.0);
  #ifdef USE_IMPORT_MAP
    base *= texture2D(tMap, vUv);
  #endif
  #ifdef IMPORT_FOLIAGE
    if (base.a < 0.5) discard;
  #endif
  vec3 N = normalize(vWorldNorm);
  #ifdef IMPORT_FOLIAGE
    if (!gl_FrontFacing) N = -N;
    // Crown normals lean up & out so leaf cards shade as one soft canopy volume
    N = normalize(mix(N, vec3(0.0, 1.0, 0.0), 0.35));
  #endif
  vec3 V = normalize(cameraPosition - vWorldPos);
  float camDist = length(cameraPosition - vWorldPos);
  float sunVis = sampleGoldCsm(camDist) * sampleCloudShadow(vWorldPos);
  vec3 albedo = base.rgb;
  float skyAo = mix(0.62, 1.0, smoothstep(0.0, 0.55, vLocalH));
  #ifdef IMPORT_FOLIAGE
    albedo = goldSeasonFoliage(albedo);
    vec3 col = botwShade(N, albedo, sunVis, skyAo, V, 0.3, 0.35);
    float backSun = pow(max(0.0, dot(V, -uSunDir)), 2.4);
    col += albedo * uSunCol * backSun * 0.55 * sunVis * (1.0 - uOvercast);
  #else
    vec3 col = botwShade(N, albedo, sunVis, skyAo, V, 0.16, 0.32);
  #endif
  col = botwAerialPerspective(col, vWorldPos, cameraPosition);
  gl_FragColor = vec4(col, 1.0);
}
`,
  })
}

export function makeGoldFoliageMaterial(
  shared: GoldSharedUniforms,
  tLeafAtlas: THREE.Texture,
  tCloudShadow: THREE.Texture,
): { material: THREE.ShaderMaterial; depthMaterial: THREE.MeshDepthMaterial } {
  const material = new THREE.ShaderMaterial({
    lights: true,
    side: THREE.DoubleSide,
    vertexColors: true,
    uniforms: mergeGoldUniforms(shared, {
      tLeaves: { value: tLeafAtlas },
      tCloudShadow: { value: tCloudShadow },
      uWindDir: shared.uWindDir,
      uAlphaCut: { value: 0.45 },
    }),
    vertexShader: /* glsl */ `
${GOLD_VERT_HEAD}
uniform float uTime;
uniform vec2 uWindDir;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec4 vCol;

void main() {
  vUv = uv;
  vCol = vec4(1.0);
  #ifdef USE_COLOR
    vCol = color;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vCol.rgb *= instanceColor;
  #endif

  vec3 wSeed = position;
  #ifdef USE_INSTANCING
    wSeed = (instanceMatrix * vec4(position, 1.0)).xyz;
  #endif
  float phase = wSeed.x * 0.22 + wSeed.z * 0.19 + uv.x * 3.8;
  float sway = sin(uTime * 1.85 + phase) * 0.11 * vCol.a;
  vec3 localPos = position + vec3(uWindDir.x, 0.28, uWindDir.y) * sway;
  vec3 localNorm = normal;
  ${GOLD_WORLD_XFORM}
  vWorldPos = worldPosition.xyz;
  vWorldNorm = worldNormal;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`,
    fragmentShader: /* glsl */ `
${GOLD_FRAG_HEAD}
uniform sampler2D tLeaves;
uniform float uAlphaCut;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec4 vCol;

void main() {
  vec4 tex = texture2D(tLeaves, vUv);
  if (tex.a < uAlphaCut) discard;

  vec3 N = normalize(vWorldNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float camDist = length(cameraPosition - vWorldPos);
  float sunVis = sampleGoldCsm(camDist) * sampleCloudShadow(vWorldPos);

  vec3 albedo = goldSeasonFoliage(tex.rgb * vCol.rgb * vec3(1.02, 1.06, 0.88));
  vec3 col = botwShade(N, albedo, sunVis, clamp(vCol.r, 0.45, 1.0), V, 0.26, 0.50);

  // BotW sunlit crown translucency glow along sunlit canopy silhouettes
  float backSun = pow(max(0.0, dot(V, -uSunDir)), 2.6);
  col += albedo * uSunCol * (backSun * 0.5 + 0.1 * clamp(dot(N, uSunDir) * 0.5 + 0.5, 0.0, 1.0)) * sunVis * (1.0 - uOvercast);

  col = botwAerialPerspective(col, vWorldPos, cameraPosition);
  gl_FragColor = vec4(col, 1.0);
}
`,
  })

  const depthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: tLeafAtlas,
    alphaTest: 0.45,
    side: THREE.DoubleSide,
  })

  return { material, depthMaterial }
}

export function makeGoldRoadMaterial(
  shared: GoldSharedUniforms,
  tRoadAlbedo: THREE.Texture,
  tRoadNrm: THREE.Texture,
  tCloudShadow: THREE.Texture,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: true,
    transparent: true,
    depthWrite: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
    uniforms: mergeGoldUniforms(shared, {
      tRoad: { value: tRoadAlbedo },
      tRoadNrm: { value: tRoadNrm },
      uNoSnow: { value: 1.0 },
      tCloudShadow: { value: tCloudShadow },
    }),
    vertexShader: /* glsl */ `
${GOLD_VERT_HEAD}
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;

void main() {
  vUv = uv;
  vec3 localPos = position;
  vec3 localNorm = normal;
  ${GOLD_WORLD_XFORM}
  vWorldPos = worldPosition.xyz;
  vWorldNorm = worldNormal;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`,
    fragmentShader: /* glsl */ `
${GOLD_FRAG_HEAD}
uniform sampler2D tRoad;
uniform sampler2D tRoadNrm;
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;

void main() {
  // vUv.x spans 0..1 across full carriageway + gravel skirt; soft alpha taper fuses road outer dirt edges into terrain!
  float edgeMask = smoothstep(0.0, 0.075, vUv.x) * (1.0 - smoothstep(0.925, 1.0, vUv.x));
  if (edgeMask < 0.02) discard;

  vec3 baseN = normalize(vWorldNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float camDist = length(cameraPosition - vWorldPos);

  vec3 roadTex = texture2D(tRoad, vec2(vUv.x, vUv.y * 0.14)).rgb;
  vec3 roadNrm = texture2D(tRoadNrm, vec2(vUv.x, vUv.y * 0.14)).rgb;

  // Subtle painted center dashes & edge white stripes softened by asphalt wear
  float centerGap = fract(vUv.y * 0.11);
  float centerLine = (1.0 - smoothstep(0.008, 0.017, abs(vUv.x - 0.5))) * step(0.45, centerGap);
  float sideLine = (1.0 - smoothstep(0.009, 0.018, abs(vUv.x - 0.165))) + (1.0 - smoothstep(0.009, 0.018, abs(vUv.x - 0.835)));
  vec3 asphalt = mix(roadTex * vec3(0.96, 0.94, 0.90), vec3(0.84, 0.81, 0.74), clamp(centerLine * 0.45 + sideLine * 0.40, 0.0, 0.55));

  vec3 N = perturbNormal(baseN, vWorldPos, vec2(vUv.x, vUv.y * 0.14), roadNrm, 0.36);
  float sunVis = sampleGoldCsm(camDist) * sampleCloudShadow(vWorldPos);
  asphalt *= mix(1.0, 0.58, uWet);
  vec3 col = botwShade(N, asphalt, sunVis, 0.94, V, 0.16, 0.18);
  // Grazing sun sheen on worn tarmac, strongest along the two polished tyre tracks
  float tracks = exp(-pow((vUv.x - 0.36) * 14.0, 2.0)) + exp(-pow((vUv.x - 0.64) * 14.0, 2.0));
  vec3 Hs = normalize(V + uSunDir);
  float sheen = pow(max(0.0, dot(N, Hs)), mix(24.0, 70.0, uWet)) * (0.10 + 0.22 * tracks + 1.4 * uWet);
  col += uSunCol * sheen * sunVis * (1.0 - uOvercast * 0.85);
  float wetFres = pow(1.0 - max(0.0, dot(baseN, V)), 3.0);
  col = mix(col, mix(uSkyHorizon, uFogCol, 0.5), clamp(wetFres * 0.8 + 0.06, 0.0, 1.0) * uWet * 0.62);
  col = botwAerialPerspective(col, vWorldPos, cameraPosition);
  gl_FragColor = vec4(col, edgeMask);
}
`,
  })
}

export function makeGoldWaterMaterial(
  shared: GoldSharedUniforms,
  tSkyPanorama: THREE.Texture,
  tCloudShadow: THREE.Texture,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uSunDir: shared.uSunDir,
      uSunCol: shared.uSunCol,
      uShadowTint: shared.uShadowTint,
      uBounceCol: shared.uBounceCol,
      uFogCol: shared.uFogCol,
      uSkyTop: shared.uSkyTop,
      uSkyHorizon: shared.uSkyHorizon,
      uTime: shared.uTime,
      uDiorama: shared.uDiorama,
      uOvercast: shared.uOvercast,
      uFogDensity: shared.uFogDensity,
      tSky: { value: tSkyPanorama },
      tCloudShadow: { value: tCloudShadow },
      // Per-pixel seabed depth from the eroded heightmap (bound once height.bin streams in)
      tHeight: { value: null },
      uHasHeight: { value: 0 },
      uWorldMin: { value: -1300 },
      uWorldSpan: { value: 2600 },
      uMinY: { value: -16 },
      uMaxY: { value: 400 },
    },
    vertexShader: /* glsl */ `
attribute float aDepth;
varying vec3 vWorldPos;
varying float vDepth;
void main() {
  vDepth = aDepth;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`,
    fragmentShader: /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uFogCol;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform float uTime;
uniform float uOvercast;
uniform float uFogDensity;
uniform sampler2D tSky;
uniform sampler2D tCloudShadow;
uniform sampler2D tHeight;
uniform float uHasHeight;
uniform float uWorldMin;
uniform float uWorldSpan;
uniform float uMinY;
uniform float uMaxY;

varying vec3 vWorldPos;
varying float vDepth;

float seabedY(vec2 xz) {
  vec2 p = clamp((xz - uWorldMin) / uWorldSpan, 0.001, 0.999) * 511.0;
  vec2 f = fract(p);
  vec2 i0 = floor(p);
  vec4 c00 = texture2D(tHeight, (i0 + 0.5) / 512.0);
  vec4 c10 = texture2D(tHeight, (min(i0 + vec2(1.0, 0.0), 511.0) + 0.5) / 512.0);
  vec4 c01 = texture2D(tHeight, (min(i0 + vec2(0.0, 1.0), 511.0) + 0.5) / 512.0);
  vec4 c11 = texture2D(tHeight, (min(i0 + vec2(1.0, 1.0), 511.0) + 0.5) / 512.0);
  float h00 = (c00.r * 65280.0 + c00.g * 255.0) / 65535.0;
  float h10 = (c10.r * 65280.0 + c10.g * 255.0) / 65535.0;
  float h01 = (c01.r * 65280.0 + c01.g * 255.0) / 65535.0;
  float h11 = (c11.r * 65280.0 + c11.g * 255.0) / 65535.0;
  return mix(uMinY, uMaxY, mix(mix(h00, h10, f.x), mix(h01, h11, f.x), f.y));
}

float h21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float n2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y);
}

void main() {
  float depth = vDepth;
  vec2 hUv = (vWorldPos.xz - uWorldMin) / uWorldSpan;
  if (uHasHeight > 0.5 && hUv.x > 0.004 && hUv.x < 0.996 && hUv.y > 0.004 && hUv.y < 0.996) {
    depth = max(0.0, -seabedY(vWorldPos.xz) + 0.25);
  }
  if (depth <= 0.02) discard;
  vec3 V = normalize(cameraPosition - vWorldPos);
  float camDist = length(vWorldPos - cameraPosition);
  // Ripples fade with distance but a long swell always remains (no flat plastic sea)
  float waveAtten = 0.3 + 0.7 * (1.0 - smoothstep(95.0, 720.0, camDist));
  vec2 xz = vWorldPos.xz;
  float n1 = n2(xz * 0.095 + vec2(uTime * 0.22, -uTime * 0.16));
  float n2v = n2(xz * 0.235 + vec2(-uTime * 0.26, uTime * 0.12));
  float swell = sin(dot(xz, vec2(0.021, 0.013)) - uTime * 0.7) * 0.5 + sin(dot(xz, vec2(-0.012, 0.027)) - uTime * 0.55) * 0.5;
  vec3 N = normalize(vec3(((n1 - 0.5) * 0.12 + (n2v - 0.5) * 0.07) * waveAtten + swell * 0.035, 1.0, ((n2v - 0.5) * 0.12) * waveAtten + swell * 0.02));

  // Linear Aegean palette (no double gamma): crystal turquoise shoal -> teal -> deep sapphire
  vec3 colShoal = vec3(0.06, 0.48, 0.42);
  vec3 colMid = vec3(0.02, 0.20, 0.32);
  vec3 colDeep = vec3(0.008, 0.07, 0.18);
  vec3 wCol = mix(colShoal, colMid, smoothstep(0.3, 3.2, depth));
  wCol = mix(wCol, colDeep, smoothstep(3.2, 10.5, depth));

  // Pixel-accurate shore foam collar & breaking surf lines
  float foam = (1.0 - smoothstep(0.02, 0.9, depth - (n1 - 0.5) * 0.45));
  float surfWave = smoothstep(0.62, 0.9, sin(depth * 3.8 - uTime * 1.4 + n1 * 2.4)) * (1.0 - smoothstep(0.4, 2.6, depth));
  wCol = mix(wCol, vec3(0.80, 0.87, 0.90) * 1.35, clamp(foam * 0.78 + surfWave * 0.5, 0.0, 0.9) * (0.35 + 0.65 * waveAtten));

  // Sky panorama reflection + HDR sun glitter path (feeds the bloom)
  vec3 R = reflect(-V, N);
  float rAz = atan(R.z, R.x) / 6.2831853 + 0.5;
  float rEl = clamp(R.y * 0.85 + 0.12, 0.02, 0.98);
  vec3 skyRef = texture2D(tSky, vec2(rAz, rEl)).rgb * 1.35;
  float fresnel = 0.03 + 0.6 * pow(1.0 - max(0.0, dot(N, V)), 4.5);
  wCol = mix(wCol, skyRef, fresnel);

  vec3 H = normalize(V + normalize(uSunDir));
  float spec = pow(max(0.0, dot(N, H)), 220.0) * (5.0 * waveAtten + 0.8);
  wCol += uSunCol * spec * (1.0 - uOvercast);

  float farMelt = smoothstep(520.0, 3400.0, camDist);
  wCol = mix(wCol, uSkyHorizon * 1.5, farMelt * 0.75);
  // Grey sky: the sea turns slate and loses its sparkle; fog swallows the horizon
  wCol = mix(wCol, wCol * 0.55 + uFogCol * 0.35, uOvercast * 0.7);
  wCol = mix(wCol, uFogCol, clamp(1.0 - exp(-camDist * uFogDensity), 0.0, 1.0));
  float alpha = smoothstep(0.02, 0.45, depth);
  gl_FragColor = vec4(wCol, clamp(alpha, 0.82, 0.98));
}
`,
  })
}

export function makeGoldSkyMaterial(
  shared: GoldSharedUniforms,
  tSkyPanorama: THREE.Texture,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      tSky: { value: tSkyPanorama },
      uSunDir: shared.uSunDir,
      uSunCol: shared.uSunCol,
      uSkyTop: shared.uSkyTop,
      uSkyHorizon: shared.uSkyHorizon,
      uFogCol: shared.uFogCol,
      uOvercast: shared.uOvercast,
      uFogDensity: shared.uFogDensity,
      // The light the painted panorama was tuned under: other times of day tint relative to it
      uRefTop: { value: new THREE.Color('#3c8fd8') },
      uRefHorizon: { value: new THREE.Color('#7cc2ec') },
    },
    vertexShader: /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: /* glsl */ `
uniform sampler2D tSky;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uFogCol;
uniform float uOvercast;
uniform float uFogDensity;
uniform vec3 uRefTop;
uniform vec3 uRefHorizon;
varying vec3 vDir;

void main() {
  vec3 dir = normalize(vDir);
  float az = atan(dir.z, dir.x) / 6.2831853 + 0.5;
  float el = clamp(dir.y * 1.25 + 0.10, 0.01, 0.99);
  vec3 sky = texture2D(tSky, vec2(az, el)).rgb;
  // Time of day: tint the painted sky by the active light relative to the light it was painted for
  float hk = clamp(dir.y * 1.6, 0.0, 1.0);
  vec3 ratio = clamp(mix(uSkyHorizon, uSkyTop, hk) / max(mix(uRefHorizon, uRefTop, hk), vec3(0.02)), vec3(0.25), vec3(2.2));
  sky *= mix(vec3(1.0), ratio, 0.7);
  float dayK = smoothstep(-0.04, 0.30, uSunDir.y);
  sky *= mix(vec3(0.60, 0.56, 0.70), vec3(1.0), dayK);
  // Low sun: warm glow along the horizon toward the sun
  vec2 hd = normalize(dir.xz + vec2(1e-4));
  vec2 hs = normalize(uSunDir.xz + vec2(1e-4));
  float toward = pow(max(0.0, dot(hd, hs)), 2.0);
  float lowSun = smoothstep(0.45, 0.05, uSunDir.y);
  sky += uSunCol * lowSun * toward * (1.0 - smoothstep(0.0, 0.35, dir.y)) * 0.35;
  // Soft warm afternoon sun disc & subtle halo (hidden behind a grey deck)
  float sDot = max(0.0, dot(dir, normalize(uSunDir)));
  sky += uSunCol * (pow(sDot, 12.0) * 0.22 + smoothstep(0.9985, 0.9996, sDot) * 1.15) * (1.0 - uOvercast);
  // Weather: grey cloud deck keeping a hint of the painted clouds, then fog closes in
  float lum = dot(sky, vec3(0.2126, 0.7152, 0.0722));
  vec3 greyDeck = uFogCol * mix(0.80, 1.06, smoothstep(0.25, 0.85, lum)) * mix(0.92, 1.0, smoothstep(-0.05, 0.5, dir.y));
  sky = mix(sky, greyDeck, uOvercast * 0.9);
  sky = mix(sky, uFogCol, clamp(uFogDensity * 350.0, 0.0, 1.0));
  // Match the scene's HDR sun (GOLD_SKY_HDR) so AgX keeps the sky bright and airy
  sky *= 1.65;
  gl_FragColor = vec4(sky, 1.0);
}
`,
  })
}

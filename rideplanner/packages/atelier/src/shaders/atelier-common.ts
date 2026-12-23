import * as THREE from 'three'

export interface AtelierSharedUniforms {
  uSunDir: { value: THREE.Vector3 }
  uSunCol: { value: THREE.Color }
  uShadowTint: { value: THREE.Color }
  uBounceCol: { value: THREE.Color }
  uFogCol: { value: THREE.Color }
  uFogNear: { value: number }
  uFogFar: { value: number }
  uSkyTop: { value: THREE.Color }
  uSkyMid: { value: THREE.Color }
  uSkyBot: { value: THREE.Color }
  uTime: { value: number }
  uWindDir: { value: THREE.Vector2 }
  uWindStrength: { value: number }
  uDiorama: { value: number }
  /** Weather & season (setWeather / setSeason): flat grey light, ground fog, wet road, autumn, spring, snow */
  uOvercast: { value: number }
  uFogDensity: { value: number }
  uWet: { value: number }
  uAutumn: { value: number }
  uSpring: { value: number }
  uSnowCover: { value: number }
}

export function createAtelierSharedUniforms(): AtelierSharedUniforms {
  return {
    uSunDir: { value: new THREE.Vector3(0.56, 0.56, -0.61).normalize() },
    uSunCol: { value: new THREE.Color('#fff5dd') },
    uShadowTint: { value: new THREE.Color('#6486c0') },
    uBounceCol: { value: new THREE.Color('#dec08e') },
    uFogCol: { value: new THREE.Color('#add3ee') },
    uFogNear: { value: 650 },
    uFogFar: { value: 16_500 },
    uSkyTop: { value: new THREE.Color('#277bd0') },
    uSkyMid: { value: new THREE.Color('#77bfe9') },
    uSkyBot: { value: new THREE.Color('#f4ead6') },
    uTime: { value: 0 },
    uWindDir: { value: new THREE.Vector2(0.76, 0.65) },
    uWindStrength: { value: 1.0 },
    uDiorama: { value: 0 },
    uOvercast: { value: 0 },
    uFogDensity: { value: 0 },
    uWet: { value: 0 },
    uAutumn: { value: 0 },
    uSpring: { value: 0 },
    uSnowCover: { value: 0 },
  }
}

export function mergeAtelierUniforms<T extends Record<string, THREE.IUniform>>(
  shared: AtelierSharedUniforms,
  extra: T,
): Record<string, THREE.IUniform> {
  // Clone Three's built-in lights & material-local uniforms, then bind shared uniforms by LIVE reference
  // so setStyleMode / setLight / setSeason / uTime animate every ShaderMaterial without uniform staleness.
  const merged = THREE.UniformsUtils.merge([THREE.UniformsLib.lights, extra])
  Object.assign(merged, shared)
  return merged
}

export const ATELIER_VERT_HEAD = /* glsl */ `
#include <common>
#include <shadowmap_pars_vertex>
`

export const ATELIER_WORLD_XFORM = /* glsl */ `
vec4 atelierLocalPos = vec4(localPos, 1.0);
vec3 atelierLocalNorm = localNorm;
#ifdef USE_INSTANCING
  atelierLocalPos = instanceMatrix * atelierLocalPos;
  atelierLocalNorm = mat3(instanceMatrix) * atelierLocalNorm;
#endif
vec4 worldPosition = modelMatrix * atelierLocalPos;
vec3 worldNormal = normalize(mat3(modelMatrix) * atelierLocalNorm);
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  vec4 shadowWorldPos = worldPosition + vec4(worldNormal * directionalLightShadows[0].shadowNormalBias, 0.0);
  vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * shadowWorldPos;
#endif
`

export const ATELIER_FRAG_HEAD = /* glsl */ `
#include <common>
#include <packing>
#include <shadowmap_pars_fragment>

uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uShadowTint;
uniform vec3 uBounceCol;
uniform vec3 uFogCol;
uniform float uFogNear;
uniform float uFogFar;
uniform vec3 uSkyTop;
uniform vec3 uSkyMid;
uniform vec3 uSkyBot;
uniform float uTime;
uniform float uDiorama;
uniform float uOvercast;
uniform float uFogDensity;
uniform float uWet;
uniform float uAutumn;
uniform float uSpring;
uniform float uSnowCover;
// Material-local: 1 keeps snow off (roads)
uniform float uNoSnow;

// Season tint for leaves, needles & grass tufts (autumn amber, spring freshness, winter frost)
vec3 atelierSeasonFoliage(vec3 a) {
  float l = dot(a, vec3(0.299, 0.587, 0.114));
  vec3 autumnCol = mix(vec3(0.66, 0.24, 0.07), vec3(0.98, 0.64, 0.18), smoothstep(0.10, 0.42, l)) * (0.55 + 0.9 * l);
  a = mix(a, autumnCol, uAutumn * 0.82);
  a = mix(a, a * vec3(1.04, 1.15, 0.90) + vec3(0.015, 0.03, 0.0), uSpring * 0.6);
  a = mix(a, vec3(l) * vec3(0.72, 0.76, 0.74), uSnowCover * 0.45);
  return a;
}

// Season tint for green ground only (rock, sand & paving keep their colour)
vec3 atelierSeasonGround(vec3 a) {
  float green = smoothstep(0.015, 0.06, a.g - max(a.r, a.b));
  float l = dot(a, vec3(0.299, 0.587, 0.114));
  vec3 dry = vec3(l) * vec3(1.34, 1.06, 0.58);
  vec3 b = mix(a, dry, uAutumn * 0.55);
  b = mix(b, b * vec3(1.02, 1.12, 0.90), uSpring * 0.45);
  return mix(a, b, green);
}

float atelierCloudShadowBase(vec3 worldPos) {
  vec2 p = worldPos.xz * (uDiorama < 0.5 ? 0.00044 : 0.00085) + vec2(uTime * 0.012, -uTime * 0.008);
  float w1 = sin(p.x * 1.7 + sin(p.y * 1.3)) * 0.5 + 0.5;
  float w2 = cos(p.y * 2.1 - sin(p.x * 1.5)) * 0.5 + 0.5;
  if (uDiorama < 0.5) {
    return mix(0.56, 1.0, smoothstep(0.28, 0.64, w1 * 0.58 + w2 * 0.42));
  }
  return mix(0.76, 1.0, smoothstep(0.24, 0.72, w1 * 0.58 + w2 * 0.42));
}

// Under a grey sky there is no direct sun to cast cloud shadows
float atelierCloudShadow(vec3 worldPos) {
  return mix(atelierCloudShadowBase(worldPos), 1.0, uOvercast);
}

float sampleSunVisibility() {
  float sunVis = 1.0;
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    DirectionalLightShadow dShadow = directionalLightShadows[0];
    sunVis = getShadow(
      directionalShadowMap[0],
      dShadow.shadowMapSize,
      dShadow.shadowIntensity,
      dShadow.shadowBias,
      dShadow.shadowRadius,
      vDirectionalShadowCoord[0]
    );
  #endif
  return sunVis;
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

vec3 atelierShadeBase(vec3 N, vec3 albedo, float sunVis, vec3 V, float wrapAmt, float rimAmt) {
  float ndl = dot(N, uSunDir);
  if (uDiorama > 0.5) {
    // Tactile matte-clay tabletop lighting: clean studio terminator, deep warm umber-taupe shadows & subtle polymer rim
    float clayBand = smoothstep(-wrapAmt - 0.06, wrapAmt + 0.36, ndl);
    float castShade = mix(0.24, 1.0, sunVis);
    float sunAmt = clayBand * castShade;
    float zenithLift = max(0.0, N.y * 0.45 + 0.55);
    vec3 warmSun = uSunCol * vec3(1.03, 0.99, 0.93);
    vec3 sunlit = albedo * warmSun * (1.12 + 0.12 * smoothstep(0.35, 0.90, ndl) * sunVis);
    vec3 warmShadowTint = mix(uShadowTint, vec3(0.47, 0.40, 0.36), 0.78);
    vec3 shadowCol = albedo * (warmShadowTint * (0.64 + 0.34 * zenithLift) + uBounceCol * 0.24);
    vec3 col = mix(shadowCol, sunlit, sunAmt);
    float clayRim = pow(1.0 - max(dot(N, V), 0.0), 3.2);
    col += warmSun * clayRim * rimAmt * 0.12 * (0.35 + 0.65 * max(N.y, 0.0)) * (0.4 + 0.6 * sunVis);
    return col;
  }
  // Studio Ghibli / Makoto Shinkai 3-band anime cel-gouache lighting with deep cobalt shadows & sunlit warmth
  float crispVis = smoothstep(0.24, 0.72, sunVis);
  float softBand = smoothstep(-wrapAmt, wrapAmt + 0.12, ndl);
  float celBand = smoothstep(-0.01, 0.055, ndl);
  float litBand = mix(softBand, celBand, 0.90);
  float castShade = mix(0.14, 1.0, crispVis);
  float sunAmt = litBand * castShade;
  float warmLift = smoothstep(0.42, 0.72, ndl) * crispVis;
  float sssBand = exp(-pow((ndl - 0.04) * 5.0, 2.0)) * crispVis;

  vec3 animeSun = uSunCol * vec3(1.06, 1.01, 0.92);
  vec3 sunlit = albedo * animeSun * (1.22 + 0.22 * warmLift) + albedo * vec3(1.0, 0.54, 0.26) * (sssBand * 0.20);
  float groundBounce = max(0.0, -N.y * 0.45 + 0.45);
  float skyBounce = max(0.0, N.y * 0.5 + 0.5);
  vec3 animeShadow = mix(uShadowTint, vec3(0.32, 0.48, 0.86), 0.48);
  vec3 shadowCol = albedo * (animeShadow * (0.48 + 0.26 * skyBounce) + uBounceCol * (0.16 * groundBounce));

  vec3 col = mix(shadowCol, sunlit, sunAmt);

  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  float sunSide = smoothstep(-0.08, 0.68, dot(V, -uSunDir) * 0.5 + ndl * 0.65);
  float rimStep = smoothstep(0.46, 0.78, fresnel);
  col += animeSun * rimStep * sunSide * rimAmt * sunVis * 0.34;
  return col;
}

// Weather & season wrapper: snow on upward faces, softened shadows and flat sky light under overcast
vec3 atelierShade(vec3 N, vec3 albedo, float sunVis, vec3 V, float wrapAmt, float rimAmt) {
  float snowK = uSnowCover * (1.0 - uNoSnow) * smoothstep(0.50, 0.86, N.y);
  vec3 a = mix(albedo, vec3(0.88, 0.91, 0.96), snowK);
  vec3 col = atelierShadeBase(N, a, mix(sunVis, 1.0, uOvercast * 0.7), V, wrapAmt, rimAmt * (1.0 - uOvercast * 0.8));
  float skyBounce = max(0.0, N.y * 0.5 + 0.5);
  vec3 flatSky = a * mix(uFogCol, uSkyMid, 0.35) * (0.62 + 0.38 * skyBounce) * 1.3;
  return mix(col, flatSky, uOvercast * 0.78);
}

vec3 atelierHorizonCol(vec3 viewDir) {
  float lowSun = smoothstep(0.55, 0.16, uSunDir.y);
  vec3 crystalHor = mix(vec3(0.70, 0.88, 0.98), mix(uFogCol, vec3(1.0, 0.82, 0.64), lowSun * 0.58), 0.40 + lowSun * 0.42);
  float mie = pow(max(dot(viewDir, normalize(uSunDir)), 0.0), 6.0) * (0.20 + lowSun * 0.34);
  return crystalHor + uSunCol * mie;
}

vec3 atelierHazeBase(vec3 col, vec3 worldPos, vec3 camPos) {
  float d = length(worldPos - camPos);
  if (uDiorama > 0.5) {
    // Cleaner miniature foreground & crisp pastel cerulean-cream aerial perspective (avoids muddy beige haze)
    float midHaze = smoothstep(1900.0, 9200.0, d) * 0.14;
    float farHaze = smoothstep(6200.0, uFogFar, d) * 0.46;
    float toeMist = smoothstep(750.0, 2600.0, d) * smoothstep(380.0, 45.0, worldPos.y) * 0.10;
    float amt = clamp(midHaze + farHaze + toeMist, 0.0, 0.72);
    vec3 dioHaze = mix(vec3(0.76, 0.86, 0.93), vec3(0.91, 0.90, 0.85), smoothstep(0.18, 0.84, farHaze));
    return mix(col, dioHaze, amt);
  }
  vec3 viewDir = normalize(worldPos - camPos);
  float sunLow = smoothstep(0.55, 0.16, uSunDir.y);
  float midHaze = smoothstep(900.0, 5200.0, d) * 0.24;
  float farHaze = smoothstep(3400.0, uFogFar * 0.88, d);
  float toeMist = smoothstep(280.0, 1650.0, d) * smoothstep(380.0, 30.0, worldPos.y) * 0.14;
  float hMask = clamp(1.0 - (worldPos.y - 35.0) / 560.0, 0.18, 1.0);
  float midAmt = clamp(midHaze * (0.45 + 0.55 * hMask) + toeMist, 0.0, 0.46);
  vec3 horizonCol = atelierHorizonCol(viewDir);
  vec3 ceruleanFog = mix(vec3(0.28, 0.56, 0.90), horizonCol, smoothstep(0.08, 0.72, farHaze + toeMist * 0.55));
  vec3 warmHaze = mix(ceruleanFog, uFogCol * vec3(1.04, 0.96, 0.92), sunLow * 0.22);
  float forwardScatter = pow(max(dot(viewDir, normalize(uSunDir)), 0.0), 5.0) * smoothstep(450.0, 3400.0, d) * (0.10 + sunLow * 0.16) * (1.0 - farHaze);
  vec3 outCol = mix(col, warmHaze, midAmt) + uSunCol * forwardScatter;
  float horizonMelt = smoothstep(uFogFar * 0.38, uFogFar * 0.84, d);
  return mix(outCol, horizonCol, horizonMelt);
}

// Aerial perspective plus the weather's ground fog (fog, rain, snow close the view)
vec3 atelierHaze(vec3 col, vec3 worldPos, vec3 camPos) {
  vec3 c = atelierHazeBase(col, worldPos, camPos);
  float wf = 1.0 - exp(-length(worldPos - camPos) * uFogDensity);
  return mix(c, uFogCol, clamp(wf, 0.0, 1.0));
}
`

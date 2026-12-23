import * as THREE from 'three'
import type { PaintedAtlas } from '../textures/painted-atlas'
import {
  ATELIER_FRAG_HEAD,
  ATELIER_VERT_HEAD,
  ATELIER_WORLD_XFORM,
  mergeAtelierUniforms,
  type AtelierSharedUniforms,
} from './atelier-common'

/** BotW / Studio Ghibli alpha-cutout canopy cards with sphere-projected normals & warm backlit SSS */
export function makeCanopyMaterial(atlas: PaintedAtlas, shared: AtelierSharedUniforms): {
  material: THREE.ShaderMaterial
  depthMaterial: THREE.MeshDepthMaterial
} {
  const material = new THREE.ShaderMaterial({
    lights: true,
    side: THREE.DoubleSide,
    vertexColors: true,
    uniforms: mergeAtelierUniforms(shared, {
      tLeaves: { value: atlas.leafAtlasTex },
      uAlphaCut: { value: 0.48 },
    }),
    vertexShader: /* glsl */ `
${ATELIER_VERT_HEAD}

uniform float uTime;
uniform vec2 uWindDir;
uniform float uWindStrength;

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
  #ifdef USE_INSTANCING_COLOR
    vTint *= instanceColor;
  #endif

  // Gentle wind flutter weighted toward outer branch/leaf tips
  vec3 worldSeedPos = position;
  #ifdef USE_INSTANCING
    worldSeedPos = (instanceMatrix * vec4(position, 1.0)).xyz;
  #endif
  float phase = worldSeedPos.x * 0.24 + worldSeedPos.z * 0.19 + uv.x * 4.5;
  float gust = sin(uTime * 1.9 + phase) * 0.08 * uWindStrength * smoothstep(0.15, 0.9, uv.y);
  vec3 localPos = position + vec3(uWindDir.x, 0.32, uWindDir.y) * gust;
  vec3 localNorm = normal;
  ${ATELIER_WORLD_XFORM}
  vWorldPos = worldPosition.xyz;
  vWorldNorm = worldNormal;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`,
    fragmentShader: /* glsl */ `
${ATELIER_FRAG_HEAD}

uniform sampler2D tLeaves;
uniform float uAlphaCut;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vTint;

void main() {
  vec4 tex = texture2D(tLeaves, vUv);
  if (tex.a < uAlphaCut) discard;

  float rimClean = smoothstep(uAlphaCut, 0.88, tex.a);
  vec3 cleanRgb = mix(tex.rgb * vec3(0.84, 0.90, 0.78), tex.rgb, rimClean);

  vec3 N = normalize(vWorldNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float sunVis = sampleSunVisibility();

  vec3 albedo = cleanRgb * vTint;
  vec3 shaded = atelierShade(N, atelierSeasonFoliage(albedo), sunVis, V, 0.24, 0.45);

  // Painterly backlit sun translucency through outer leaf silhouettes
  float backSun = pow(max(dot(V, -uSunDir), 0.0), 2.4);
  float ndlSoft = clamp(dot(N, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
  shaded += albedo * uSunCol * (backSun * 0.28 + ndlSoft * 0.08) * sunVis;

  shaded = atelierHaze(shaded, vWorldPos, cameraPosition);
  gl_FragColor = vec4(shaded, 1.0);
  #include <colorspace_fragment>
}
`,
  })

  const depthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: atlas.leafAtlasTex,
    alphaTest: 0.48,
    side: THREE.DoubleSide,
  })

  return { material, depthMaterial }
}

/** Studio Ghibli normal-transferred billboard-puff foliage with billowy Kazuo Oga volume & golden top-crown glow */
export function makeGhibliPuffMaterial(atlas: PaintedAtlas, shared: AtelierSharedUniforms): {
  material: THREE.ShaderMaterial
  depthMaterial: THREE.ShaderMaterial
} {
  const material = new THREE.ShaderMaterial({
    lights: true,
    side: THREE.DoubleSide,
    vertexColors: true,
    uniforms: mergeAtelierUniforms(shared, {
      tPuff: { value: atlas.ghibliPuffTex },
      uAlphaCut: { value: 0.48 },
    }),
    vertexShader: /* glsl */ `
${ATELIER_VERT_HEAD}

attribute vec2 aCorner;
attribute vec3 aDomeNormal;

uniform float uTime;
uniform vec2 uWindDir;
uniform float uWindStrength;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vTint;
varying float vLocalY;

void main() {
  vLocalY = position.y;
  vTint = vec3(1.0);
  #ifdef USE_COLOR
    vTint *= color;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vTint *= instanceColor;
  #endif

  vec3 instOrigin = vec3(0.0);
  #ifdef USE_INSTANCING
    instOrigin = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  #endif
  float flipRollHash = fract(sin(dot(instOrigin.xz, vec2(39.346, 11.135))) * 24634.6345);
  float rollHash = fract(sin(dot(instOrigin.xz, vec2(12.9898, 78.233))) * 43758.5453);
  float uCenter = uv.x < 0.5 ? 0.25 : 0.75;
  vUv = vec2(flipRollHash > 0.5 ? (uCenter * 2.0 - uv.x) : uv.x, uv.y);

  float instAng = (rollHash - 0.5) * 0.42;
  float ca = cos(instAng);
  float sa = sin(instAng);
  vec2 rotCorner = vec2(aCorner.x * ca - aCorner.y * sa, aCorner.x * sa + aCorner.y * ca);

  vec4 worldCenter = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    worldCenter = instanceMatrix * worldCenter;
  #endif
  worldCenter = modelMatrix * worldCenter;

  float phase = worldCenter.x * 0.14 + worldCenter.z * 0.11 + vUv.x * 3.2;
  float gust = sin(uTime * 1.5 + phase) * 0.14 * uWindStrength * smoothstep(0.08, 1.25, position.y);
  worldCenter.xyz += vec3(uWindDir.x, 0.24, uWindDir.y) * gust;

  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec2 instScale = vec2(1.0);
  #ifdef USE_INSTANCING
    instScale = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
  #endif

  vec4 worldPosition = vec4(
    worldCenter.xyz + camRight * (rotCorner.x * instScale.x) + camUp * (rotCorner.y * instScale.y),
    1.0
  );

  vec3 localDome = aDomeNormal;
  #ifdef USE_INSTANCING
    localDome = mat3(instanceMatrix) * localDome;
  #endif
  vec3 worldNormal = normalize(mat3(modelMatrix) * localDome);

  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    vec4 shadowWorldPos = worldPosition + vec4(worldNormal * directionalLightShadows[0].shadowNormalBias, 0.0);
    vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * shadowWorldPos;
  #endif

  vWorldPos = worldPosition.xyz;
  vWorldNorm = worldNormal;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`,
    fragmentShader: /* glsl */ `
${ATELIER_FRAG_HEAD}

uniform sampler2D tPuff;
uniform float uAlphaCut;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vTint;
varying float vLocalY;

void main() {
  vec4 tex = texture2D(tPuff, vUv);
  float aaCut = max(0.38, uAlphaCut - min(0.06, fwidth(tex.a) * 0.5));
  if (tex.a < aaCut) discard;

  vec3 cleanRgb = tex.rgb;
  float blossomT = smoothstep(1.08, 1.32, vTint.r / max(0.05, vTint.g));
  float puffLum = dot(cleanRgb, vec3(0.30, 0.59, 0.11));
  cleanRgb = mix(cleanRgb, vec3(min(1.0, puffLum * 1.68)), blossomT);

  vec3 N = normalize(vWorldNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float camDist = length(vWorldPos - cameraPosition);
  float sunVis = camDist < 260.0 ? mix(sampleSunVisibility(), 1.0, smoothstep(180.0, 260.0, camDist)) : 1.0;

  float groveWave = 0.5 + 0.5 * sin(vWorldPos.x * 0.0036 + sin(vWorldPos.z * 0.0029) * 1.4);
  float ridgeSun = 0.5 + 0.5 * cos(vWorldPos.z * 0.0042 - vWorldPos.x * 0.0024);
  float crownBand = smoothstep(0.15, 0.95, vLocalY);
  vec3 coolPineTint = vec3(0.56, 0.84, 0.72);
  vec3 lushOakTint  = vec3(0.84, 0.99, 0.70);
  vec3 warmSunTint  = vec3(1.06, 1.02, 0.74);
  vec3 macroTint = mix(coolPineTint, lushOakTint, smoothstep(0.20, 0.66, groveWave));
  macroTint = mix(macroTint, warmSunTint, smoothstep(0.52, 0.88, ridgeSun) * 0.50);
  macroTint = mix(macroTint, vec3(1.0), blossomT * 0.72);

  sunVis *= atelierCloudShadow(vWorldPos);
  vec3 crownWarm = mix(vec3(0.84, 0.94, 0.90), vec3(1.16, 1.12, 0.78), crownBand);
  crownWarm = mix(crownWarm, mix(vec3(0.95, 0.92, 0.98), vec3(1.14, 1.06, 1.06), crownBand), blossomT);
  vec3 albedo = cleanRgb * vTint * macroTint * crownWarm;
  // Keep foreground foliage puffy & sculptural while gently smoothing far forest ridges
  float farWaveT = smoothstep(140.0, 440.0, camDist);
  vec3 waveN = normalize(mix(N, vec3(0.0, 1.0, 0.0), farWaveT * 0.55));
  vec3 shaded = atelierShade(waveN, atelierSeasonFoliage(albedo), sunVis, V, 0.18, 0.48);
  if (uDiorama < 0.5) {
    // 3-step Kazuo Oga anime foliage light: crisp chartreuse/blossom crest + luminous emerald/rose mid + cool cobalt-teal/violet undersides
    float canopyNdl = dot(waveN, uSunDir) * sunVis;
    float chartreuseCrest = smoothstep(0.18, 0.52, canopyNdl) * crownBand;
    float coolUnder = smoothstep(0.32, -0.35, dot(N, uSunDir)) * (1.0 - crownBand * 0.65);
    shaded += albedo * mix(vec3(0.32, 0.36, 0.08), vec3(0.45, 0.28, 0.34), blossomT) * chartreuseCrest;
    shaded = mix(shaded, shaded * mix(vec3(0.76, 0.88, 1.14), vec3(0.96, 0.78, 0.96), blossomT), coolUnder * 0.42);
    shaded += albedo * mix(vec3(0.08, 0.22, 0.22), vec3(0.24, 0.14, 0.20), blossomT);
    float ravShade = smoothstep(0.18, 0.72, groveWave * 0.65 + ridgeSun * 0.35);
    vec3 ravineCol = shaded * mix(mix(vec3(0.46, 0.74, 0.78), vec3(0.78, 0.68, 0.92), blossomT), vec3(1.12, 1.10, 0.90), ravShade);
    shaded = mix(shaded, ravineCol, farWaveT * 0.58);
  } else {
    shaded += albedo * vec3(0.06, 0.11, 0.07);
    vec3 ravineCol = shaded * mix(vec3(0.45, 0.62, 0.58), vec3(1.06, 1.04, 0.94), smoothstep(0.18, 0.72, groveWave * 0.65 + ridgeSun * 0.35));
    shaded = mix(shaded, ravineCol, farWaveT * 0.52);
  }

  // Subtle golden backlit top-crown glow & painterly sunlit canopy halo
  float crownLift = smoothstep(0.25, 1.35, vLocalY);
  float backSun = pow(max(dot(V, -uSunDir), 0.0), 2.3);
  float ndlSoft = clamp(dot(N, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
  shaded += albedo * uSunCol * (backSun * (uDiorama < 0.5 ? 0.34 : 0.22) + ndlSoft * crownLift * 0.11) * sunVis;

  shaded = atelierHaze(shaded, vWorldPos, cameraPosition);
  gl_FragColor = vec4(shaded, 1.0);
  #include <colorspace_fragment>
}
`,
  })

  const depthMaterial = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      tPuff: { value: atlas.ghibliPuffTex },
      uAlphaCut: { value: 0.48 },
      uTime: shared.uTime,
      uWindDir: shared.uWindDir,
      uWindStrength: shared.uWindStrength,
    },
    vertexShader: /* glsl */ `
attribute vec2 aCorner;
uniform float uTime;
uniform vec2 uWindDir;
uniform float uWindStrength;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 worldCenter = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    worldCenter = instanceMatrix * worldCenter;
  #endif
  worldCenter = modelMatrix * worldCenter;
  float phase = worldCenter.x * 0.14 + worldCenter.z * 0.11 + vUv.x * 3.2;
  float gust = sin(uTime * 1.5 + phase) * 0.14 * uWindStrength * smoothstep(0.08, 1.25, position.y);
  worldCenter.xyz += vec3(uWindDir.x, 0.24, uWindDir.y) * gust;
  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec2 instScale = vec2(1.0);
  #ifdef USE_INSTANCING
    instScale = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
  #endif
  vec4 worldPosition = vec4(
    worldCenter.xyz + camRight * (aCorner.x * instScale.x) + camUp * (aCorner.y * instScale.y),
    1.0
  );
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`,
    fragmentShader: /* glsl */ `
#include <common>
#include <packing>
uniform sampler2D tPuff;
uniform float uAlphaCut;
varying vec2 vUv;
void main() {
  if (texture2D(tPuff, vUv).a < uAlphaCut) discard;
  gl_FragColor = packDepthToRGBA(gl_FragCoord.z);
}
`,
  })

  return { material, depthMaterial }
}

/** 3D shadow-casting crossed-card cypress material with cylindrical normals & top breeze */
export function makeCypressCardMaterial(atlas: PaintedAtlas, shared: AtelierSharedUniforms): {
  material: THREE.ShaderMaterial
  depthMaterial: THREE.MeshDepthMaterial
} {
  const material = new THREE.ShaderMaterial({
    lights: true,
    side: THREE.DoubleSide,
    vertexColors: true,
    uniforms: mergeAtelierUniforms(shared, {
      tPuff: { value: atlas.ghibliPuffTex },
      uAlphaCut: { value: 0.48 },
    }),
    vertexShader: /* glsl */ `
${ATELIER_VERT_HEAD}

uniform float uTime;
uniform vec2 uWindDir;
uniform float uWindStrength;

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
  #ifdef USE_INSTANCING_COLOR
    vTint *= instanceColor;
  #endif

  vec3 seedW = position;
  #ifdef USE_INSTANCING
    seedW = (instanceMatrix * vec4(position, 1.0)).xyz;
  #endif
  float sway = sin(uTime * 1.45 + seedW.x * 0.21 + seedW.z * 0.17) * 0.055 * uWindStrength * smoothstep(0.1, 1.0, position.y);
  vec3 localPos = position + vec3(uWindDir.x, 0.0, uWindDir.y) * sway;
  vec3 localNorm = normal;
  ${ATELIER_WORLD_XFORM}
  vWorldPos = worldPosition.xyz;
  vWorldNorm = worldNormal;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`,
    fragmentShader: /* glsl */ `
${ATELIER_FRAG_HEAD}

uniform sampler2D tPuff;
uniform float uAlphaCut;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vTint;

void main() {
  vec4 tex = texture2D(tPuff, vUv);
  float aaCut = max(0.34, uAlphaCut - min(0.08, fwidth(tex.a) * 0.6));
  if (tex.a < aaCut) discard;

  vec3 N = normalize(vWorldNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float camDist = length(vWorldPos - cameraPosition);
  float sunVis = camDist < 260.0 ? mix(sampleSunVisibility(), 1.0, smoothstep(180.0, 260.0, camDist)) : 1.0;
  sunVis *= atelierCloudShadow(vWorldPos);

  vec3 albedo = tex.rgb * vec3(1.04, 1.14, 0.96) * vTint;
  vec3 shaded = atelierShade(N, atelierSeasonFoliage(albedo), sunVis, V, 0.20, 0.38);
  shaded += albedo * vec3(0.08, 0.16, 0.14);
  shaded = atelierHaze(shaded, vWorldPos, cameraPosition);
  gl_FragColor = vec4(shaded, 1.0);
  #include <colorspace_fragment>
}
`,
  })

  const depthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: atlas.ghibliPuffTex,
    alphaTest: 0.48,
    side: THREE.DoubleSide,
  })

  return { material, depthMaterial }
}

/** Sunlit cinnamon-umber pine bark material */
export function makeBarkMaterial(atlas: PaintedAtlas, shared: AtelierSharedUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: true,
    vertexColors: true,
    uniforms: mergeAtelierUniforms(shared, {
      tBark: { value: atlas.barkTex },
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

uniform sampler2D tBark;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vTint;

void main() {
  vec3 N = normalize(vWorldNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float sunVis = sampleSunVisibility();

  vec3 barkTex = texture2D(tBark, vUv * vec2(1.4, 3.2)).rgb;
  vec3 albedo = barkTex * vTint * mix(0.76, 1.0, smoothstep(0.0, 0.25, vUv.y));
  if (uDiorama < 0.5) {
    float barkNdl = smoothstep(-0.08, 0.34, dot(N, uSunDir)) * sunVis;
    float barkGrain = dot(barkTex, vec3(0.3, 0.59, 0.11));
    // Rich warm umber/cinnamon wood bark that resists blue-violet shift in shaded trunk halves
    vec3 barkShade = vec3(0.32, 0.19, 0.11) * (0.78 + 0.36 * barkGrain);
    vec3 barkLit = vec3(0.60, 0.38, 0.21) * (0.84 + 0.30 * barkGrain);
    albedo = mix(barkShade, barkLit, barkNdl);
  }
  vec3 shaded = atelierShade(N, albedo, sunVis, V, 0.20, 0.12);
  if (uDiorama < 0.5) {
    // Keep bark shadow warm cedar-umber rather than violet
    vec3 warmUmber = albedo * vec3(0.86, 0.62, 0.44);
    shaded = mix(shaded, max(shaded, warmUmber), 0.82 * (1.0 - smoothstep(0.0, 0.35, dot(N, uSunDir) * sunVis)));
  }
  shaded = atelierHaze(shaded, vWorldPos, cameraPosition);

  gl_FragColor = vec4(shaded, 1.0);
  #include <colorspace_fragment>
}
`,
  })
}

/** Instanced roadside & rocky-verge wildflower grass tufts blending softly into terrain light */
export function makeGrassTuftMaterial(atlas: PaintedAtlas, shared: AtelierSharedUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: true,
    side: THREE.DoubleSide,
    vertexColors: false,
    uniforms: mergeAtelierUniforms(shared, {
      tTuft: { value: atlas.grassTuftTex },
    }),
    vertexShader: /* glsl */ `
${ATELIER_VERT_HEAD}

uniform float uTime;
uniform vec2 uWindDir;
uniform float uWindStrength;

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
  #ifdef USE_INSTANCING_COLOR
    vTint *= instanceColor;
  #endif

  vec3 localPos = position;
  vec3 seedW = position;
  #ifdef USE_INSTANCING
    seedW = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  #endif
  float sway = sin(uTime * 2.2 + seedW.x * 0.37 + seedW.z * 0.29) * 0.13 * uWindStrength * smoothstep(0.05, 1.0, uv.y);
  localPos.x += uWindDir.x * sway;
  localPos.z += uWindDir.y * sway;

  // Blend card normal predominantly upward so tufted grass sits seamlessly on sunny turf
  vec3 localNorm = normalize(mix(normal, vec3(0.0, 1.0, 0.0), 0.72));
  ${ATELIER_WORLD_XFORM}
  vWorldPos = worldPosition.xyz;
  vWorldNorm = worldNormal;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`,
    fragmentShader: /* glsl */ `
${ATELIER_FRAG_HEAD}

uniform sampler2D tTuft;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vTint;

void main() {
  vec4 tex = texture2D(tTuft, vUv);
  if (tex.a < 0.36) discard;

  float rimClean = smoothstep(0.36, 0.88, tex.a);
  vec3 cleanRgb = mix(tex.rgb * vec3(0.98, 1.12, 0.62), tex.rgb * vec3(1.16, 1.20, 0.88), rimClean);
  // Softly blend base of tufts toward sunlit meadow chartreuse so tufts melt seamlessly into anime grass
  cleanRgb = mix(cleanRgb * vec3(1.02, 1.12, 0.80), cleanRgb, smoothstep(0.0, 0.78, vUv.y));

  vec3 N = normalize(vWorldNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float sunVis = sampleSunVisibility();

  vec3 albedo = cleanRgb * vTint;
  vec3 shaded = atelierShade(N, atelierSeasonFoliage(albedo), sunVis, V, 0.2, 0.32);
  shaded = atelierHaze(shaded, vWorldPos, cameraPosition);

  gl_FragColor = vec4(shaded, 1.0);
  #include <colorspace_fragment>
}
`,
  })
}

/** Multi-lobed painterly Kazuo Oga volumetric tree crowns (Mediterranean holm-oak & Aleppo pine woods) */
export function makeVolumetricForestMaterial(atlas: PaintedAtlas, shared: AtelierSharedUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: true,
    vertexColors: true,
    uniforms: mergeAtelierUniforms(shared, {
      tLeaves: { value: atlas.leafAtlasTex },
    }),
    vertexShader: /* glsl */ `
${ATELIER_VERT_HEAD}

uniform float uTime;
uniform vec2 uWindDir;
uniform float uWindStrength;

varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vTint;
varying vec3 vLocalNorm;

void main() {
  vTint = vec3(1.0);
  #ifdef USE_COLOR
    vTint *= color;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vTint *= instanceColor;
  #endif

  vec3 seedW = position;
  #ifdef USE_INSTANCING
    seedW = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  #endif
  float swayPhase = seedW.x * 0.13 + seedW.z * 0.11;
  float gust = sin(uTime * 1.45 + swayPhase) * 0.11 * uWindStrength * smoothstep(0.0, 0.9, position.y + 0.35);
  vec3 localPos = position + vec3(uWindDir.x, 0.2, uWindDir.y) * gust;
  vec3 localNorm = normal;
  vLocalNorm = normalize(normal);
  ${ATELIER_WORLD_XFORM}
  vWorldPos = worldPosition.xyz;
  vWorldNorm = worldNormal;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`,
    fragmentShader: /* glsl */ `
${ATELIER_FRAG_HEAD}

uniform sampler2D tLeaves;

varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vTint;
varying vec3 vLocalNorm;

void main() {
  vec3 N = normalize(vWorldNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float sunVis = sampleSunVisibility();

  // Subtle leaf-brushstroke gouache breakup across the curved crown volume
  vec2 brushUv = vec2(fract(vWorldPos.x * 0.09 + vLocalNorm.x * 0.35) * 0.45 + 0.04, fract(vWorldPos.y * 0.11 + vWorldPos.z * 0.09) * 0.45 + 0.04);
  vec3 brushSample = texture2D(tLeaves, brushUv).rgb;
  float dapple = dot(brushSample, vec3(0.30, 0.59, 0.11));
  float crownLift = smoothstep(-0.35, 0.85, vLocalNorm.y);
  vec3 albedo = vTint * (0.76 + 0.44 * dapple) * (0.78 + 0.34 * crownLift);

  vec3 shaded = atelierShade(N, atelierSeasonFoliage(albedo), sunVis, V, 0.28, 0.36);

  // Subtle golden backlit canopy halo
  float backSun = pow(max(dot(V, -uSunDir), 0.0), 2.5);
  shaded += albedo * uSunCol * (backSun * 0.18 * crownLift) * sunVis;

  shaded = atelierHaze(shaded, vWorldPos, cameraPosition);
  gl_FragColor = vec4(shaded, 1.0);
  #include <colorspace_fragment>
}
`,
  })
}

/**
 * Chunky faceted matte-clay & smooth wood-model material for Tabletop Diorama trees (Style B).
 * Clean matte polymer-clay planes (`flatN` blend), warm under-canopy self-AO & soft clay ridge sheen.
 */
export function makeDioramaClayMaterial(shared: AtelierSharedUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    lights: true,
    vertexColors: true,
    uniforms: mergeAtelierUniforms(shared, {}),
    vertexShader: /* glsl */ `
${ATELIER_VERT_HEAD}

varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vTint;
varying float vLocalY;

void main() {
  vTint = vec3(1.0);
  #ifdef USE_COLOR
    vTint *= color;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vTint *= instanceColor;
  #endif
  vLocalY = position.y;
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
varying float vLocalY;

void main() {
  vec3 smoothN = normalize(vWorldNorm);
  vec3 flatN = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)) + vec3(0.0, 1e-6, 0.0));
  if (dot(flatN, smoothN) < 0.0) flatN = -flatN;
  vec3 N = normalize(mix(smoothN, flatN, 0.72));
  vec3 V = normalize(cameraPosition - vWorldPos);
  float sunVis = sampleSunVisibility() * atelierCloudShadow(vWorldPos);

  // Subtle sculpted-clay under-crown warm AO & top sunlit chartreuse lift
  float heightAO = mix(0.72, 1.06, smoothstep(0.02, 0.92, vLocalY));
  float topSun = smoothstep(0.15, 0.85, dot(N, uSunDir)) * sunVis;
  vec3 clayCol = vTint * heightAO * mix(vec3(1.0), vec3(1.10, 1.07, 0.88), topSun * 0.42);

  // Warm canopy sky/ground ambient bounce prevents shaded tree halves from crushing into muddy charcoal
  vec3 shaded = atelierShade(N, atelierSeasonFoliage(clayCol), sunVis, V, 0.34, 0.24);
  vec3 softFill = clayCol * mix(vec3(0.42, 0.44, 0.36), vec3(0.56, 0.60, 0.48), smoothstep(-0.3, 0.7, N.y));
  shaded = max(shaded, softFill);

  // Gentle tactile matte-clay / painted wood ridge micro-sheen
  vec3 H = normalize(uSunDir + V);
  float claySpec = pow(max(dot(N, H), 0.0), 16.0) * smoothstep(0.0, 0.45, dot(N, uSunDir)) * sunVis;
  shaded += uSunCol * claySpec * 0.12;

  shaded = atelierHaze(shaded, vWorldPos, cameraPosition);
  gl_FragColor = vec4(shaded, 1.0);
  #include <colorspace_fragment>
}
`,
  })
}

import * as THREE from 'three'
import {
  ATELIER_FRAG_HEAD,
  ATELIER_VERT_HEAD,
  ATELIER_WORLD_XFORM,
  mergeAtelierUniforms,
  type AtelierSharedUniforms,
} from './atelier-common'

export function makeWaterMaterial(
  shared: AtelierSharedUniforms,
  mountainMode = false,
  waterStyle: 'sea' | 'river' | 'lake' = mountainMode ? 'river' : 'sea',
): THREE.ShaderMaterial {
  const styleCode = waterStyle === 'lake' ? 2.0 : waterStyle === 'river' ? 1.0 : 0.0
  return new THREE.ShaderMaterial({
    lights: true,
    transparent: true,
    depthWrite: true,
    uniforms: mergeAtelierUniforms(shared, {
      uRiverMode: { value: mountainMode || waterStyle === 'river' ? 1.0 : 0.0 },
      uWaterStyle: { value: styleCode },
    }),
    vertexShader: /* glsl */ `
${ATELIER_VERT_HEAD}

attribute float aDepth;
attribute float aShore;

varying vec3 vWorldPos;
varying float vDepth;
varying float vShore;

void main() {
  vDepth = aDepth;
  vShore = aShore;
  vec3 localPos = position;
  vec3 localNorm = normal;
  ${ATELIER_WORLD_XFORM}
  vWorldPos = worldPosition.xyz;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`,
    fragmentShader: /* glsl */ `
${ATELIER_FRAG_HEAD}

uniform float uRiverMode;
uniform float uWaterStyle;

varying vec3 vWorldPos;
varying float vDepth;
varying float vShore;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise21(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  float depth = max(0.0, vDepth);
  if (depth <= 0.008) discard;

  vec3 V = normalize(cameraPosition - vWorldPos);
  vec2 xz = vWorldPos.xz;

  float isLake = uWaterStyle > 1.5 ? 1.0 : 0.0;
  float isRiver = uRiverMode > 0.5 && isLake < 0.5 ? 1.0 : 0.0;
  float calmWater = max(isRiver, isLake);

  // Dual animated wave normals for crisp caustics & Schlick reflection shimmer
  vec2 flowOffset1 = isRiver > 0.5
    ? vec2(uTime * 0.12, uTime * 0.85)
    : (isLake > 0.5 ? vec2(uTime * 0.14, -uTime * 0.10) : vec2(uTime * 0.28, -uTime * 0.21));
  vec2 flowOffset2 = isRiver > 0.5
    ? vec2(-uTime * 0.14, uTime * 1.12)
    : (isLake > 0.5 ? vec2(-uTime * 0.11, uTime * 0.15) : vec2(-uTime * 0.36, uTime * 0.18));
  float n1 = noise21(xz * (isRiver > 0.5 ? 0.24 : 0.16) + flowOffset1);
  float n2 = noise21(xz * (isRiver > 0.5 ? 0.48 : 0.36) + flowOffset2);
  float nFar = noise21(xz * 0.055 + vec2(-uTime * 0.1, uTime * 0.08));
  vec3 N = normalize(vec3((n1 - 0.5) * 0.15 + (n2 - 0.5) * 0.10, 1.0, (n2 - 0.5) * 0.15 - (nFar - 0.5) * 0.07));

  // Jewel-like anime coastal bathymetry vs deep crystal river/lake palettes
  vec3 colShoal = isLake > 0.5 ? vec3(0.16, 0.72, 0.66) : (isRiver > 0.5 ? vec3(0.11, 0.42, 0.42) : vec3(0.16, 0.90, 0.80));
  vec3 colTurq  = isLake > 0.5 ? vec3(0.06, 0.52, 0.62) : (isRiver > 0.5 ? vec3(0.07, 0.30, 0.42) : vec3(0.05, 0.62, 0.84));
  vec3 colCeru  = isLake > 0.5 ? vec3(0.04, 0.34, 0.56) : (isRiver > 0.5 ? vec3(0.05, 0.22, 0.36) : vec3(0.05, 0.38, 0.70));
  vec3 colDeep  = isLake > 0.5 ? vec3(0.03, 0.22, 0.44) : (isRiver > 0.5 ? vec3(0.04, 0.16, 0.30) : vec3(0.014, 0.112, 0.45));

  vec3 waterCol = mix(colShoal, colTurq, smoothstep(0.12, 1.9, depth));
  waterCol = mix(waterCol, colCeru, smoothstep(1.9, 5.2, depth));
  waterCol = mix(waterCol, colDeep, smoothstep(5.2, 11.5, depth));

  if (uDiorama < 0.5 && isRiver < 0.5 && isLake < 0.5) {
    // Translucent sunlit pale sandy seabed in < 2.4m cove shallows
    float coveSand = noise21(xz * 0.45 + vec2(1.9, -2.3)) * 0.6 + noise21(xz * 1.1) * 0.4;
    vec3 coveBed = vec3(0.42, 0.78, 0.66) * (0.90 + 0.20 * coveSand);
    float shallowBedVis = (1.0 - smoothstep(0.15, 2.4, depth)) * 0.36;
    waterCol = mix(waterCol, coveBed, shallowBedVis);
  }

  if (uDiorama > 0.5) {
    // Tabletop crystal-resin water: vibrant translucent emerald-turquoise harbor shoals -> rich sapphire-teal offshore
    float seabedSand = noise21(xz * 0.85 + vec2(3.1, -1.7)) * 0.55 + noise21(xz * 2.1) * 0.45;
    vec3 sandBed = isRiver > 0.5 ? vec3(0.22, 0.28, 0.20) : vec3(0.48, 0.52, 0.34) * (0.86 + 0.28 * seabedSand);
    float bedVis = (1.0 - smoothstep(0.18, calmWater > 0.5 ? 2.2 : 3.4, depth)) * (isRiver > 0.5 ? 0.36 : 0.48);
    vec3 resinTurq = isLake > 0.5 ? vec3(0.05, 0.50, 0.50) : (isRiver > 0.5 ? vec3(0.06, 0.28, 0.27) : vec3(0.06, 0.62, 0.60));
    vec3 resinMid = isLake > 0.5 ? vec3(0.04, 0.34, 0.46) : (isRiver > 0.5 ? vec3(0.05, 0.20, 0.24) : vec3(0.05, 0.44, 0.54));
    vec3 resinDeep = isLake > 0.5 ? vec3(0.03, 0.20, 0.36) : (isRiver > 0.5 ? vec3(0.04, 0.14, 0.20) : vec3(0.04, 0.25, 0.44));
    waterCol = mix(resinTurq, resinMid, smoothstep(0.4, 3.2, depth));
    waterCol = mix(waterCol, resinDeep, smoothstep(3.2, 9.5, depth));
    waterCol = mix(waterCol, sandBed, bedVis);
    // Warm quay/pier/shore contact shadow grounding piers & boats into the resin surface
    float shoreOcc = 1.0 - smoothstep(0.0, 2.4, max(0.0, vShore));
    waterCol *= 1.0 - shoreOcc * 0.32;
  }

  // Clean subtle sunlit cove caustics & trig-lattice in Diorama (remove coarse squiggle loops in Anime mode!)
  vec2 cUv1 = mat2(0.86, -0.50, 0.50, 0.86) * xz * 1.45 + flowOffset1 * 0.55;
  vec2 cUv2 = mat2(0.60, 0.80, -0.80, 0.60) * xz * 1.85 - flowOffset2 * 0.45;
  float web1 = abs(sin(cUv1.x + sin(cUv1.y * 0.9)) + cos(cUv1.y + cos(cUv1.x * 0.8)));
  float web2 = abs(sin(cUv2.x * 0.9 - cos(cUv2.y)) + cos(cUv2.y * 0.9 + sin(cUv2.x)));
  float causticWeb = smoothstep(0.42, 0.04, min(web1, web2));
  float caustic = uDiorama > 0.5
    ? pow(causticWeb, 1.5) * (1.0 - smoothstep(0.4, calmWater > 0.5 ? 2.0 : 3.2, depth)) * (1.0 - isRiver * 0.45)
    : smoothstep(0.28, 0.04, web1) * (1.0 - smoothstep(0.25, calmWater > 0.5 ? 1.5 : 1.8, depth)) * 0.12;
  waterCol += (isRiver > 0.5 ? vec3(0.06, 0.14, 0.12) : (isLake > 0.5 ? vec3(0.08, 0.18, 0.16) : vec3(0.12, 0.28, 0.24))) * caustic * (uDiorama > 0.5 ? 0.92 : 0.72);

  // Sharp stylized concentric white cel-foam surf wave arcs hugging rocky headlands, beaches & piers
  float surfWave = sin(vShore * 0.52 - uTime * 1.45 + n1 * 2.6);
  float surfWave2 = sin(vShore * 0.94 - uTime * 1.9 + n2 * 2.2);
  float nearShore = 1.0 - smoothstep(0.0, calmWater > 0.5 ? 6.2 : 34.0, max(0.0, vShore));
  float depthEdge = 1.0 - smoothstep(calmWater > 0.5 ? 0.02 : 0.05, calmWater > 0.5 ? 0.58 : 1.55, depth);
  float outerSurf = max(smoothstep(0.42, 0.74, surfWave), smoothstep(0.56, 0.82, surfWave2) * 0.78) * smoothstep(0.35, 26.0, vShore) * nearShore * (calmWater > 0.5 ? 0.14 : 1.0);
  float innerFoam = smoothstep(calmWater > 0.5 ? 0.44 : 0.22, 0.74, depthEdge + n2 * 0.24 - 0.10);
  float foamMask = clamp(max(innerFoam, outerSurf), 0.0, 1.0);
  if (uDiorama < 0.5 && calmWater < 0.5) {
    // Crisp cel-quantized surf collars & bright sunlit wave-crest foam
    foamMask = smoothstep(0.24, 0.46, foamMask);
  } else if (uDiorama > 0.5) {
    // Tight crisp 0.30 m resin foam collar at rocks, steps & piers (zero giant blurry lake blotches!)
    float tightEdge = 1.0 - smoothstep(0.01, calmWater > 0.5 ? 0.24 : 0.45, depth);
    foamMask = clamp(max(smoothstep(0.38, 0.88, tightEdge + n2 * 0.14), outerSurf * 0.35), 0.0, 1.0);
  }

  float flowRipple = noise21(vec2(xz.x * 0.35, xz.y * 0.08 + uTime * 0.4));
  float brushStreak = isRiver > 0.5
    ? smoothstep(0.56, 0.84, flowRipple * 0.65 + n2 * 0.35) * smoothstep(0.5, 5.2, depth)
    : (uDiorama > 0.5 ? smoothstep(0.82, 0.94, n1 * 0.6 + n2 * 0.4) * smoothstep(3.5, 12.0, depth) : smoothstep(0.84, 0.96, n1 * 0.5 + n2 * 0.5) * smoothstep(2.0, 14.0, depth));
  float foamBlend = uDiorama > 0.5 ? (calmWater > 0.5 ? 0.45 : 0.90) : (calmWater > 0.5 ? 0.22 : 0.98);
  waterCol = mix(waterCol, vec3(0.97, 0.99, 1.0), foamMask * foamBlend + brushStreak * (uDiorama > 0.5 ? 0.08 : (isRiver > 0.5 ? 0.28 : 0.16)));

  // Grazing Schlick Fresnel darkened by lush bank-canopy reflection & crisp cloud/sky reflections on Seine / Annecy
  float ndv = max(dot(N, V), 0.0);
  float fresnel = calmWater > 0.5
    ? (0.08 + (uDiorama < 0.5 ? 0.68 : 0.38) * pow(1.0 - ndv, 3.4))
    : (0.06 + (uDiorama < 0.5 ? 0.72 : 0.44) * pow(1.0 - ndv, 3.6));
  vec3 reflDir = reflect(-V, N);
  vec2 reflCloudUv = xz * 0.00075 + reflDir.xz / max(0.18, reflDir.y) * 0.045 + vec2(uTime * 0.004, -uTime * 0.003);
  float reflCloud = smoothstep(0.42, 0.82, noise21(reflCloudUv) * 0.65 + noise21(reflCloudUv * 2.1) * 0.35);
  vec3 skyBaseRef = calmWater > 0.5 ? mix(uSkyMid, uSkyBot, 0.42) : mix(vec3(0.36, 0.72, 0.96), vec3(0.76, 0.92, 1.00), 0.42);
  vec3 skyRef = uDiorama < 0.5 ? mix(skyBaseRef, vec3(0.97, 0.96, 0.94), reflCloud * 0.42) : skyBaseRef;
  float bankMask = 1.0 - smoothstep(0.0, calmWater > 0.5 ? 16.5 : 11.0, max(0.0, vShore));
  if (calmWater > 0.5) {
    skyRef = mix(skyRef, vec3(0.07, 0.21, 0.17), bankMask * (isLake > 0.5 ? 0.52 : 0.70));
  }
  vec3 baseWater = waterCol * (0.94 + 0.14 * uSunCol) * mix(0.72, 1.0, atelierCloudShadow(vWorldPos));
  vec3 shaded = mix(baseWater, skyRef, isRiver > 0.5 ? fresnel * (uDiorama < 0.5 ? 0.68 : 0.36) : fresnel * (isLake > 0.5 ? 0.76 : 0.22));
  if (calmWater > 0.5) {
    shaded *= 1.0 - bankMask * (isLake > 0.5 ? 0.18 : 0.30);
    if (isRiver > 0.5) {
      float bridgeShadow = smoothstep(22.0, 5.0, abs(xz.y - 60.0)) * smoothstep(36.0, 10.0, abs(xz.x - 132.0));
      shaded *= 1.0 - bridgeShadow * 0.42;
    }
  }

  float dioWaveN = noise21(xz * 1.4 + flowOffset1 * 1.4) * 0.55 + noise21(xz * 2.9 - flowOffset2 * 1.3) * 0.45;
  vec3 ripN = uDiorama > 0.5 ? normalize(vec3((dioWaveN - 0.5) * 0.34, 1.0, (n2 - 0.5) * 0.30)) : N;
  vec3 H = normalize(uSunDir + V);
  float spec = pow(max(dot(ripN, H), 0.0), uDiorama > 0.5 ? 160.0 : 88.0);
  float sparkle = smoothstep(uDiorama > 0.5 ? 0.08 : 0.18, uDiorama > 0.5 ? 0.50 : 0.62, spec * (0.76 + 0.95 * n2));
  float rippleGlint = uDiorama > 0.5
    ? pow(max(dot(ripN, H), 0.0), 42.0) * smoothstep(0.56, 0.90, dioWaveN) * (1.0 - smoothstep(40.0, 480.0, length(vWorldPos.xz - cameraPosition.xz))) * 0.58
    : smoothstep(0.84, 0.96, n2 * 0.55 + n1 * 0.45) * (1.0 - smoothstep(140.0, 900.0, length(vWorldPos.xz - cameraPosition.xz))) * (isRiver > 0.5 ? 0.22 : 0.12);
  float farDist = length(vWorldPos.xz - cameraPosition.xz);
  float pinGlint = pow(noise21(floor(xz * 1.35) + floor(uTime * 1.8) * 0.19), 3.2);
  float seaGlitterBand =
    smoothstep(180.0, 780.0, farDist) *
    smoothstep(0.42, 0.88, pinGlint) *
    smoothstep(0.12, 0.80, dot(normalize(vWorldPos.xz - cameraPosition.xz), normalize(uSunDir.xz)));
  float glMult = uDiorama > 0.5 ? 1.45 : 1.34;
  shaded += uSunCol * ((spec * 0.52 + sparkle * 0.78 + seaGlitterBand * (uDiorama < 0.5 ? 0.82 : 0.32)) * glMult + rippleGlint);

  shaded = atelierHaze(shaded, vWorldPos, cameraPosition);
  if (uDiorama < 0.5 && isRiver < 0.5 && isLake < 0.5) {
    float seaMelt = smoothstep(3800.0, 12500.0, farDist);
    shaded = mix(shaded, atelierHorizonCol(normalize(vWorldPos - cameraPosition)), seaMelt);
  }
  float alpha = clamp(smoothstep(0.0, 0.55, depth) + foamMask * 0.5, 0.0, 1.0);
  gl_FragColor = vec4(shaded, alpha);
  #include <colorspace_fragment>
}
`,
  })
}

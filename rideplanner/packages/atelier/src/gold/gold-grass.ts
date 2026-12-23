import * as THREE from 'three'
import {
  GOLD_FRAG_HEAD,
  GOLD_VERT_HEAD,
  type GoldSharedUniforms,
} from './gold-shaders'

export interface GoldGrassSystem {
  mesh: THREE.InstancedMesh
  update(camPos: THREE.Vector3): void
  dispose(): void
}

/**
 * Near-field Terrain-Matched Wind Grass Ring (0-52 m):
 * - Snaps cleanly onto world grid around the camera/cyclist (`~14,000` curved 3-tri blades in 1 draw call)
 * - Decodes packed 16-bit RGBA heightmap directly on GPU so blades hug every eroded gully & slope
 * - Inherits ground albedo at root & masks roads/cliffs/water cleanly via splat.r
 * - Tapers blade height to 0 over 34-52 m for zero pop-in
 */
export function createGoldGrassRing(
  shared: GoldSharedUniforms,
  opts: {
    mobile: boolean
    tHeight: THREE.Texture
    tSplat: THREE.Texture
    tBake: THREE.Texture
    tGrassAlbedo: THREE.Texture
    tCloudShadow: THREE.Texture
    worldMin: number
    worldSpan: number
    minY: number
    maxY: number
  },
): GoldGrassSystem {
  // Lush 2-blade V-tuft (6 triangles = denser BotW meadow silhouette in 1 draw call)
  const w0 = 0.095
  const w1 = 0.052
  const positions = new Float32Array([
    -w0, 0.0, 0.0,
     w0, 0.0, 0.0,
    -w1, 0.36, 0.05,
     w1, 0.36, 0.05,
     0.0, 0.74, 0.16,
     0.02, 0.0, -w0 * 0.9,
     0.02, 0.0,  w0 * 0.9,
    -0.06, 0.30, -w1,
    -0.06, 0.30,  w1,
    -0.18, 0.62,  0.02,
  ])
  const uvs = new Float32Array([
    0, 0,
    1, 0,
    0, 0.5,
    1, 0.5,
    0.5, 1,
    0, 0,
    1, 0,
    0, 0.5,
    1, 0.5,
    0.5, 1,
  ])
  const indices = new Uint16Array([
    0, 1, 2,
    1, 3, 2,
    2, 3, 4,
    5, 6, 7,
    6, 8, 7,
    7, 8, 9,
  ])

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(new THREE.BufferAttribute(indices, 1))
  geo.computeVertexNormals()

  // Grid cells around camera (e.g., 118x118 = 13,924 blades on desktop, 84x84 = 7,056 on mobile)
  const sideN = opts.mobile ? 84 : 118
  const count = sideN * sideN
  const spacing = 104 / sideN

  const offsets = new Float32Array(count * 3)
  let k = 0
  for (let gz = 0; gz < sideN; gz++) {
    for (let gx = 0; gx < sideN; gx++) {
      offsets[k * 3] = (gx - sideN * 0.5) * spacing
      offsets[k * 3 + 1] = gz * 0.713 + gx * 0.371
      offsets[k * 3 + 2] = (gz - sideN * 0.5) * spacing
      k++
    }
  }
  geo.setAttribute('aBladeOffset', new THREE.InstancedBufferAttribute(offsets, 3))

  const mat = new THREE.ShaderMaterial({
    lights: true,
    side: THREE.DoubleSide,
    uniforms: Object.assign(
      THREE.UniformsUtils.merge([
        THREE.UniformsLib.lights,
        {
          tHeight: { value: opts.tHeight },
          tSplat: { value: opts.tSplat },
          tBake: { value: opts.tBake },
          tGrassAlbedo: { value: opts.tGrassAlbedo },
          tCloudShadow: { value: opts.tCloudShadow },
          uFocusXZ: { value: new THREE.Vector2() },
          uGridSnap: { value: spacing },
          uWorldMin: { value: opts.worldMin },
          uWorldSpan: { value: opts.worldSpan },
          uMinY: { value: opts.minY },
          uMaxY: { value: opts.maxY },
        },
      ]),
      shared,
    ),
    vertexShader: /* glsl */ `
${GOLD_VERT_HEAD}
attribute vec3 aBladeOffset;
uniform float uSnowCover;
uniform sampler2D tHeight;
uniform sampler2D tSplat;
uniform sampler2D tGrassAlbedo;
uniform vec2 uFocusXZ;
uniform float uGridSnap;
uniform float uTime;
uniform vec2 uWindDir;
uniform float uWorldMin;
uniform float uWorldSpan;
uniform float uMinY;
uniform float uMaxY;

varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vGroundCol;
varying float vTipT;

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float samplePackedHeight(vec2 uv) {
  float texSize = 512.0;
  vec2 p = clamp(uv, 0.001, 0.999) * (texSize - 1.0);
  vec2 f = fract(p);
  vec2 i0 = floor(p);
  vec2 uv00 = (i0 + 0.5) / texSize;
  vec2 uv10 = (min(i0 + vec2(1.0, 0.0), texSize - 1.0) + 0.5) / texSize;
  vec2 uv01 = (min(i0 + vec2(0.0, 1.0), texSize - 1.0) + 0.5) / texSize;
  vec2 uv11 = (min(i0 + vec2(1.0, 1.0), texSize - 1.0) + 0.5) / texSize;

  vec4 c00 = texture2D(tHeight, uv00);
  vec4 c10 = texture2D(tHeight, uv10);
  vec4 c01 = texture2D(tHeight, uv01);
  vec4 c11 = texture2D(tHeight, uv11);

  float h00 = (c00.r * 255.0 * 256.0 + c00.g * 255.0) / 65535.0;
  float h10 = (c10.r * 255.0 * 256.0 + c10.g * 255.0) / 65535.0;
  float h01 = (c01.r * 255.0 * 256.0 + c01.g * 255.0) / 65535.0;
  float h11 = (c11.r * 255.0 * 256.0 + c11.g * 255.0) / 65535.0;
  float h01v = mix(mix(h00, h10, f.x), mix(h01, h11, f.x), f.y);
  return mix(uMinY, uMaxY, h01v);
}

void main() {
  vec2 baseSnap = floor(uFocusXZ / uGridSnap) * uGridSnap + aBladeOffset.xz;
  float jx = (hash21(baseSnap) - 0.5) * uGridSnap * 0.92;
  float jz = (hash21(baseSnap + 17.3) - 0.5) * uGridSnap * 0.92;
  vec2 wxz = baseSnap + vec2(jx, jz);

  vec2 tUv = (wxz - uWorldMin) / uWorldSpan;
  float inBounds = step(0.005, tUv.x) * step(tUv.x, 0.995) * step(0.005, tUv.y) * step(tUv.y, 0.995);
  vec4 splat = texture2D(tSplat, clamp(tUv, 0.002, 0.998));
  float grassAllow = smoothstep(0.42, 0.76, splat.r);

  float gy = samplePackedHeight(tUv);
  float aboveWater = smoothstep(0.8, 2.2, gy);
  float distCam = length(wxz - cameraPosition.xz);
  float distFade = 1.0 - smoothstep(34.0, 52.0, distCam);
  float scale = inBounds * grassAllow * aboveWater * distFade * (0.72 + 0.65 * hash21(baseSnap * 1.37)) * (1.0 - uSnowCover * 0.75);
  float isVis = step(0.08, scale);

  float yaw = hash21(baseSnap + 5.9) * 6.2831853;
  float cy = cos(yaw);
  float sy = sin(yaw);
  vec3 lp = position * vec3(1.25 * isVis, scale * 1.24 * isVis, 1.25 * isVis);
  vec3 rPos = vec3(lp.x * cy - lp.z * sy, lp.y, lp.x * sy + lp.z * cy);

  // Scrolling BotW wind wave bend weighted smoothly toward blade tip
  float tTip = uv.y;
  float windPhase = dot(wxz, uWindDir) * 0.16 - uTime * 2.4;
  float gust = (0.55 + 0.45 * sin(windPhase) + 0.25 * cos(wxz.x * 0.42 + uTime * 3.1)) * (tTip * tTip) * 0.26 * scale;
  rPos.x += uWindDir.x * gust;
  rPos.z += uWindDir.y * gust;
  rPos.y -= abs(gust) * 0.22;

  vec4 worldPosition = vec4(wxz.x + rPos.x, gy - 0.04 - (1.0 - isVis) * 80.0 + rPos.y, wxz.y + rPos.z, 1.0);
  // Upward-biased normal fuses blade root illumination cleanly into ground plane
  vec3 worldNormal = normalize(vec3(uWindDir.x * 0.18 * tTip, 1.0, uWindDir.y * 0.18 * tTip));

  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * worldPosition;
  #endif
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 1
    vDirectionalShadowCoord[1] = directionalShadowMatrix[1] * worldPosition;
  #endif

  vWorldPos = worldPosition.xyz;
  vWorldNorm = worldNormal;
  vGroundCol = texture2D(tGrassAlbedo, wxz * 0.055).rgb;
  vTipT = tTip;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`,
    fragmentShader: /* glsl */ `
${GOLD_FRAG_HEAD}
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying vec3 vGroundCol;
varying float vTipT;

void main() {
  vec3 N = normalize(vWorldNorm);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float camDist = length(cameraPosition - vWorldPos);
  float sunVis = sampleGoldCsm(camDist) * sampleCloudShadow(vWorldPos);

  // Root fuses seamlessly into terrain; sunlit tip catches vibrant BotW meadow glow
  vec3 rootCol = goldSeasonGround(mix(vGroundCol * vec3(1.02, 1.08, 0.86), vec3(0.49, 0.71, 0.24), 0.34));
  vec3 tipCol = goldSeasonGround(mix(vGroundCol * vec3(1.36, 1.40, 0.82), vec3(0.74, 0.85, 0.36), 0.42));
  vec3 albedo = mix(rootCol, tipCol, vTipT);
  vec3 col = botwShade(N, albedo, sunVis, 0.72 + 0.28 * vTipT, V, 0.24, 0.35 * vTipT);
  col = botwAerialPerspective(col, vWorldPos, cameraPosition);
  gl_FragColor = vec4(col, 1.0);
}
`,
  })

  const mesh = new THREE.InstancedMesh(geo, mat, count)
  mesh.frustumCulled = false
  mesh.castShadow = false
  mesh.receiveShadow = true

  const focusVec = mat.uniforms.uFocusXZ.value as THREE.Vector2
  return {
    mesh,
    update: (camPos: THREE.Vector3) => {
      focusVec.set(camPos.x, camPos.z)
    },
    dispose: () => {
      geo.dispose()
      mat.dispose()
    },
  }
}

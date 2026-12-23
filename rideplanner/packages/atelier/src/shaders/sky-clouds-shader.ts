import * as THREE from 'three'
import type { PaintedAtlas } from '../textures/painted-atlas'
import type { AtelierSharedUniforms } from './atelier-common'

/**
 * Maps our seamless 2048x1024 studio-painted Studio Ghibli cumulus sky dome (`sky_ghibli.webp`)
 * onto a sky sphere, orienting the towering cumulus masses cleanly over both the upper-left
 * mountain ridge and the open eastern Mediterranean horizon.
 */
export function makeAtelierSky(
  atlas: PaintedAtlas,
  shared: AtelierSharedUniforms,
  mountainMode = false,
  skyAzOffset = 0,
): THREE.Mesh {
  const geo = new THREE.SphereGeometry(48_000, 40, 28)
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      tSky: { value: atlas.skyPanoramaTex },
      uSunDir: shared.uSunDir,
      uSunCol: shared.uSunCol,
      uSkyTop: shared.uSkyTop,
      uSkyBot: shared.uSkyBot,
      uFogCol: shared.uFogCol,
      uTime: shared.uTime,
      uMountainSky: { value: mountainMode ? 1 : 0 },
      uSkyAzOffset: { value: skyAzOffset },
      uDiorama: shared.uDiorama,
      uOvercast: shared.uOvercast,
      uFogDensity: shared.uFogDensity,
    },
    vertexShader: /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
    fragmentShader: /* glsl */ `
uniform sampler2D tSky;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uSkyTop;
uniform vec3 uSkyBot;
uniform vec3 uFogCol;
uniform float uTime;
uniform float uMountainSky;
uniform float uSkyAzOffset;
uniform float uDiorama;
uniform float uOvercast;
uniform float uFogDensity;

varying vec3 vDir;

void main() {
  vec3 d = normalize(vDir);

  // Per-stage sky azimuth offset gives every TdF / Catalunya / Jura stage unique cloud compositions.
  // Omit fract() so hardware RepeatWrapping avoids a 1px mip-level jump across the azimuth seam.
  float az = atan(-d.z, d.x);
  float uOffset = (uDiorama < 0.5 && uMountainSky > 0.5 ? -0.34 : (uMountainSky > 0.5 ? 0.18 : -0.41)) + uSkyAzOffset;
  float u = (az + uOffset) / 3.14159265 + 0.5 + uTime * 0.00025;

  // Map elevation angle onto vertical panorama coordinates (slightly higher over mountain skyline)
  float el = asin(clamp(d.y, -1.0, 1.0));
  float v = uMountainSky > 0.5
    ? clamp((el - (uDiorama < 0.5 ? 0.08 : 0.04)) / (uDiorama < 0.5 ? 0.56 : 0.60), 0.02, 0.98)
    : clamp((el + 0.04) / 0.58, 0.02, 0.98);

  vec3 panoCol = texture2D(tSky, vec2(u, v)).rgb;

  // Blend smoothly above zenith cap into electric anime cerulean blue
  float topBlend = smoothstep(0.50, 0.95, d.y);
  vec3 zenithCol = uDiorama > 0.5
    ? (uMountainSky > 0.5 ? mix(uSkyTop, vec3(0.32, 0.64, 0.90), 0.35) : uSkyTop)
    : mix(uSkyTop, vec3(0.11, 0.44, 0.86), 0.55);
  vec3 col = mix(panoCol, zenithCol, topBlend);

  if (uDiorama < 0.5) {
    // Makoto Shinkai / Studio Ghibli sky: linear-calibrated cloud isolation so billowing anvil cumulus glow crisply
    float cLuma = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float cWarm = smoothstep(0.24, -0.02, col.b - col.r);
    float isCloud = smoothstep(0.26, 0.54, cLuma) * cWarm;
    float lowSun = smoothstep(0.55, 0.16, uSunDir.y);
    vec3 skyClean = mix(vec3(0.19, 0.43, 0.98), mix(uSkyTop, vec3(0.09, 0.23, 0.91), 0.55), smoothstep(-0.02, 0.46, d.y));
    vec3 crystalHor = mix(vec3(0.70, 0.88, 0.98), mix(uFogCol, vec3(1.0, 0.82, 0.64), lowSun * 0.58), 0.40 + lowSun * 0.42);
    skyClean = mix(skyClean, crystalHor, smoothstep(0.18, -0.02, d.y) * 0.76);
    vec3 cloudShad = mix(vec3(0.46, 0.60, 0.90), col * vec3(0.92, 0.96, 1.08), 0.38);
    vec3 cloudLit = max(col * vec3(1.12, 1.08, 0.98), vec3(0.96, 0.95, 0.89)) * mix(vec3(1.0), vec3(1.10, 0.93, 0.79), lowSun * 0.68);
    vec3 animeCloud = mix(cloudShad, cloudLit, smoothstep(0.40, 0.76, cLuma));
    col = mix(mix(col, skyClean, 0.88), animeCloud, isCloud);

    // Seamless 1.0 horizon lock matching atelierHorizonCol(viewDir) so ocean/far terrain never create a hard seam
    float horAzure = 1.0 - smoothstep(-0.008, 0.075, d.y);
    col = mix(col, crystalHor, horAzure);

    vec3 sunN = normalize(uSunDir);
    float sunCos = max(dot(d, sunN), 0.0);
    float sunDisc = smoothstep(0.9972, 0.9992, sunCos);
    float mieRing = pow(sunCos, 6.0) * (0.20 + lowSun * 0.34);
    float sunCorona = mieRing + pow(sunCos, 18.0) * 0.30 + pow(sunCos, 160.0) * 0.54;
    col += uSunCol * (sunCorona + sunDisc * 1.45);
  } else {
    if (uMountainSky > 0.5) {
      float pLuma = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(pLuma), col, 0.90);
      float horizonAzure = smoothstep(0.11, -0.02, d.y);
      col = mix(col, vec3(0.76, 0.87, 0.94), horizonAzure * 0.72);
    }
    float botBlend = smoothstep(0.01, -0.08, d.y);
    col = mix(col, mix(uSkyBot, vec3(0.76, 0.87, 0.94), 0.65), botBlend);
    // Soft miniature studio pastel-azure sky with clean warm-ivory horizon
    float horFade = 1.0 - smoothstep(-0.02, 0.30, d.y);
    vec3 studioSky = mix(vec3(0.46, 0.70, 0.92), vec3(0.92, 0.89, 0.82), horFade);
    col = mix(col, studioSky, 0.56);
  }

  col *= mix(vec3(1.0), uSunCol, 0.14);

  // Time of day: the sky dims and cools as the sun sinks toward the horizon
  float dayK = smoothstep(-0.04, 0.30, uSunDir.y);
  col *= mix(vec3(0.60, 0.56, 0.70), vec3(1.0), dayK);
  // Weather: grey cloud deck keeping a hint of the painted cloud structure, then fog closes in
  float skyLum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  vec3 greyDeck = uFogCol * mix(0.80, 1.06, smoothstep(0.25, 0.85, skyLum)) * mix(0.92, 1.0, smoothstep(-0.05, 0.5, d.y));
  col = mix(col, greyDeck, uOvercast * 0.9);
  col = mix(col, uFogCol, clamp(uFogDensity * 350.0, 0.0, 1.0));

  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.renderOrder = -100
  mesh.frustumCulled = false
  return mesh
}

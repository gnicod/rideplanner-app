import * as THREE from 'three'
import type { BackdropLayer } from './painted-backdrop'
import { RANGE_WEATHER } from '@terrae/engine/scene-kit'

// Sample the same ridges as the horizon once. RGBA stores elevation, tint
// and the snow line, for views where a screen-space ray would miss the peak.
// 1 KiB per landscape, shared by inlets, lakes, and the crossing surfaces.
export function ridgeStrip(layers: BackdropLayer[], base: number) {
  const size = 256
  const pixels = new Uint8Array(size * 4)
  for (let i = 0; i < size; i++) {
    const angle = ((i + 0.5) / size - 0.5) * 2 * Math.PI
    let rise = 0
    for (const layer of layers) {
      const [lo, hi] = layer.arc ?? [-Math.PI, Math.PI]
      const a = angle < lo ? angle + Math.PI * 2 : angle > hi ? angle - Math.PI * 2 : angle
      if (a < lo || a > hi) continue
      const h = Math.max(0, layer.height(a) + base)
      const y = h / Math.hypot(layer.r, h)
      if (y <= rise) continue
      rise = y
      const snow = layer.snow === undefined ? 1 : THREE.MathUtils.clamp((layer.snow + base) / Math.max(h, 1), 0, 1)
      pixels.set(
        [
          Math.round(255 * y),
          Math.round(255 * layer.haze),
          Math.round(255 * snow),
          layer.relief === 'sandstone' ? 255 : 0,
        ],
        i * 4,
      )
    }
  }
  const map = new THREE.DataTexture(pixels, size, 1)
  map.wrapS = THREE.RepeatWrapping
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}

export const WATER_SKY = `
  uniform sampler2D ridgeMap;
  uniform vec4 waterWeather;
  uniform float stormGlow;
  vec3 ridgeLight(vec3 light, vec3 ray, float ripple) {
    float a = atan(ray.z,ray.x+.00001)*.15915494+.5+ripple*.004;
    vec4 peak = texture2D(ridgeMap,vec2(a,.5));
    float level = max(0.,ray.y + .022*ripple);
    float covered = smoothstep(.003,.022,peak.x-level);
    vec3 face = mix(vec3(.19,.36,.49),vec3(.62,.27,.15),peak.w);
    face = mix(face,vec3(.78,.89,.97),smoothstep(peak.z*peak.x,peak.z*peak.x+.006,level));
    vec3 reflected = mix(light,light*face,covered*(1.-.7*peak.y));
    return reflected*(1.-.21*waterWeather.z)+vec3(.16,.21,.36)*stormGlow;
  }
  // One short-lived impact per offset cell, dissipating before its edge.
  float rainRipples(vec2 uv, float t, float distanceM) {
    if (waterWeather.z < .01 || distanceM > 54.) return 0.;
    vec2 pos = uv*1.24;
    vec2 cell = floor(pos);
    float seed = fract(sin(dot(cell,vec2(71.3,427.7)))*1642.);
    vec2 delta = fract(pos)-.5 + .21*(fract(seed*vec2(71.,33.))-.5);
    float age = fract(t*1.54+seed*3.1);
    float ring = abs(length(delta)-age*.37);
    return (1.-smoothstep(.008,.04,ring))*(1.-age)*waterWeather.z*(1.-smoothstep(18.,54.,distanceM));
  }
`

export function waterReflection(mat: THREE.Material, layers: BackdropLayer[], base: number) {
  const map = ridgeStrip(layers, base)
  const uniforms = {
    ridgeMap: { value: map },
    waterWeather: RANGE_WEATHER.rangeState,
    stormGlow: { value: 0 },
    ferryMotion: { value: new THREE.Vector4() },
  }
  if (mat instanceof THREE.ShaderMaterial && mat.uniforms.wcS) {
    Object.assign(mat.uniforms, uniforms)
    mat.fragmentShader =
      'uniform vec4 ferryMotion;\n' +
      WATER_SKY +
      mat.fragmentShader
        .replace(
          '  // (a river mirrors less:',
          `
      vec3 mirrorRay = vec3(-V.x,abs(V.y),-V.z);
      sky = ridgeLight(sky, mirrorRay, 1.4*(n1-.5)+.52*(n2-.5));
      // (a river mirrors less:`,
        )
        .replace(
          '  // How much this water mirrors',
          `
        // xy is the moving hull centre, zw its signed direction and speed.
        float underway = length(ferryMotion.zw);
        if(underway>.01) {
          vec2 offset = vW.xz-ferryMotion.xy;
          vec2 along = ferryMotion.zw/underway;
          float behind = -dot(offset,along);
          float flank = abs(dot(offset,vec2(-along.y,along.x)))-12.-.28*behind;
          float wakeBand = 1.-smoothstep(.15,2.4,abs(flank+1.66*(n2-.5)));
          float froth = smoothstep(-8.,4.,behind)*(1.-smoothstep(12.,56.,behind))*underway;
          col = mix(col,foamColor,wakeBand*froth*(.38+.52*n2));
        }
        float impacts = rainRipples(vW.xz,time,length(cameraPosition-vW));
        col += (foamColor*.31+sky*.12)*impacts*open;
        col += vec3(.09,.13,.21)*stormGlow*open*(.29+n1*.5);
        // How much this water mirrors`,
        )
    mat.needsUpdate = true
  }
  return {
    uniforms,
    dispose() {
      map.dispose()
    },
  }
}

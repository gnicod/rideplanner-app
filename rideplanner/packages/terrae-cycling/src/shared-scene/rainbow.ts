import * as T from 'three'
import { RAINBOW, bandColours, kitNation, type ChampionKit, type Nation } from '../engine/jerseys'
import { TT_FRAME } from './tt-geometry'

// Adjacent rings in the moving limb's local coordinates. The torso is
// elliptical, with the wider radius across the rider's shoulders.
export function rainbowBand(from: T.Vector3, to: T.Vector3, bottom: number, top: number, depth = 1, kit?: ChampionKit, torso = false) {
  const stripes = bandColours(kit)
  const swiss = torso && kitNation(kit) === 'CH'
  const geo = new T.CylinderGeometry(top, bottom, from.distanceTo(to), swiss ? 48 : 20, stripes.length, true).toNonIndexed()
  const colours: number[] = []
  // CylinderGeometry emits faces around the circumference first on some
  // Three versions. Classify each triangle by height before rotating it.
  const palette = stripes.map(hex => new T.Color(hex))
  const y = geo.getAttribute('position')
  const height = from.distanceTo(to)
  for (let i = 0; i < y.count; i += 3) {
    const midY = (y.getY(i) + y.getY(i+1) + y.getY(i+2)) / 3
    const row = Math.floor((.5 - midY / height) * palette.length)
    // Front and back of the Swiss jersey have a white cross on red.
    const z = Math.abs((y.getZ(i) + y.getZ(i+1) + y.getZ(i+2)) / 3)
    const c = swiss ? palette[z < height * (row === 1 ? .5 : .17) ? 1 : 0] : palette[row]
    for (let j = 0; j < 3; j++) colours.push(c.r,c.g,c.b)
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colours, 3))
  const mid = from.clone().lerp(to,.5)
  return geo.scale(depth,1,1)
    .applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),to.clone().sub(from).normalize()))
    .translate(mid.x,mid.y,mid.z)
}

export function torsoBand(hip: T.Vector3, shoulder: T.Vector3, player = false, kit?: ChampionKit) {
  const tt = hip === TT_FRAME.HIP
  const at = (u: number) => hip.clone().lerp(shoulder,u)
  if (tt) return rainbowBand(at(.46),at(.68),.188,.196,.68,kit,true)
  if (player) return rainbowBand(at(.46),at(.68),.159,.182,.8,kit,true)
  return rainbowBand(at(.46),at(.68),.186,.2,.68,kit,true)
}

export function timeTrialCuff(side: number, kit?: ChampionKit) {
  const s = TT_FRAME.SH.clone()
  s.z = .162 * side
  const elbow = new T.Vector3(.472,.922,.088 * side)
  return rainbowBand(s.clone().lerp(elbow,.79),s.lerp(elbow,.63),.047,.049,1,kit)
}

// These meshes merge many parts into one draw call. A negative red channel
// marks painted faces. Green selects a local axis and blue sets the repeat
// distance in model units, so the paint moves with the shoe, wheel or frame.
const finishes = {
  helmet: [0, .28], ttHelmet: [0, .35], glasses: [2, .19],
  frame: [0, .52], ttFrame: [0, .52], rims: [1, .6], ttWheels: [1, .6],
  cockpit: [2, .44], ttBars: [0, .24], gloves: [1, .31],
  shoes: [0, .24], socks: [1, .32],
} as const

export function rainbowPaint(slot: keyof typeof finishes, national = false) {
  const [axis, period] = finishes[slot]
  return new T.Color(national ? -2 : -1, axis, period)
}

export function paintRainbowEquipment(material: T.MeshLambertMaterial, nation?: Nation) {
  const previous = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.customProgramCacheKey = () => key + '-world-paint'
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer)
    shader.vertexShader = 'varying float paintCoordinate;\n' + shader.vertexShader.replace(
      '#include <color_vertex>', `#include <color_vertex>
      paintCoordinate = (color.g < 0.5 ? position.x : color.g < 1.5 ? -position.y : position.z) / max(color.b, 0.001);`)
    shader.uniforms.nationalPaint = { value: bandColours(nation ? `national-${nation}` : undefined).slice(0,3).map(hex => new T.Color(hex)) }
    shader.uniforms.worldPaint = { value: RAINBOW.map(hex => new T.Color(hex)) }
    shader.fragmentShader = 'varying float paintCoordinate;\nuniform vec3 worldPaint[5];\nuniform vec3 nationalPaint[3];\n' +
      shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      if (vColor.r < -0.5 && vColor.b > 0.0) {
        if (vColor.r < -1.5) diffuseColor.rgb = nationalPaint[int(floor(fract(paintCoordinate + 0.5) * 3.0))];
        else diffuseColor.rgb = worldPaint[int(min(4.0, floor(fract(paintCoordinate + 0.5) * 5.0)))];
      }`)
  }
}

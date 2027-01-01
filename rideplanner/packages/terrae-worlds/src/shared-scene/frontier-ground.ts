import { groundColour } from './ground-colour'
import type { Color, MeshLambertMaterial } from 'three'
import { smoothstep, vnoise } from '@terrae/engine/scene-kit'

const WHEAT = ['#dcb65c', '#9d9d41', '#cc9647', '#879647', '#e4c782', '#be9847']

// Use the terrain vertices for the colour transitions. A warped snow line
// leaves dark exposed ribs on steep faces and white tongues in the gullies.
export function frontierGround(id: string, x: number, z: number, y: number, slope: number, waterLevel: number, out: Color) {
  const broad = vnoise(x / 113, z / 95)
  const fleck = vnoise(x / 34, z / 43)
  const ripple = broad * .65 + fleck * .35
  if (id === 'tuscany') {
    const u = (x + .42 * z + 17 * ripple) / 119
    const v = (z - .35 * x + 12 * broad) / 89
    const field = Math.floor(u) + 7 * Math.floor(v)
    out.copy(groundColour(WHEAT[Math.abs(field) % WHEAT.length]))
    if (u - Math.floor(u) < .1 || v - Math.floor(v) < .1) out.multiplyScalar(.67)
    if (slope > .26) out.lerp(groundColour('#777236'), smoothstep(.26, .53, slope))
  } else if (id === 'utah') {
    const h = y + x * .027 + z * .041 + broad * 11 + fleck * 3
    const seam = h / 67 - Math.floor(h / 67)
    out.copy(groundColour('#c37446')).lerp(groundColour('#eca967'), smoothstep(-.45, .6, ripple))
    const rock = seam < .09 ? '#e2986b' : seam < .31 ? '#963d30' : seam > .83 ? '#a64c38' : '#bc5534'
    out.lerp(groundColour(rock), smoothstep(.12, .43, slope))
  } else {
    const ice = id === 'iceland'
    const canada = id === 'rockies'
    // Beyond the pass, spread the tree and snow lines across the longer
    // ascent. Keep the low shore of the original region unchanged.
    const relative = canada ? y - waterLevel : y
    const h = relative * (1 - smoothstep(4000, 6300, -z) * (ice ? .69 : .59))
    if (ice) {
      out.copy(groundColour('#7b902e')).lerp(groundColour('#afaf36'), smoothstep(-.32, .44, ripple))
      const lava = Math.max(smoothstep(.22, .45, slope), 1 - smoothstep(4, 10, h + 5 * ripple),
        .93 * (1 - smoothstep(-.52, -.22, ripple)))
      out.lerp(groundColour('#393749'), lava)
    } else {
      out.copy(groundColour(canada ? '#739541' : '#8ba641'))
      const forest = Math.max(smoothstep(.02, .44, ripple), smoothstep(32, 127, h))
      out.lerp(groundColour(canada ? '#225546' : '#34633d'), forest * .86)
      if (h < 4) out.lerp(groundColour('#938b7c'), 1 - smoothstep(1, 4, h))
    }
    const ledge = h / 52 + .003 * x + .001 * z + .46 * ripple
    const rock = ledge - Math.floor(ledge) < .15 ? '#747886' : ice ? '#383448' : canada ? '#565975' : '#435265'
    const high = smoothstep(ice ? 175 : 320, ice ? 280 : 505, h + 82 * ripple)
    out.lerp(groundColour(rock), Math.max(high, smoothstep(.43, 1.17, slope + .32 * fleck)))
    const snow = h + ripple * 157 - Math.min(290, slope * 134)
    const line = ice ? 265 : canada ? 416 : 496
    if (snow > line) out.lerp(groundColour('#e5edfc'), smoothstep(line, line + 55, snow))
  }
  out.multiplyScalar(.9 + .22 * broad + .21 * fleck)
}

// Keep the small grass triangles softly lit. The steep slopes keep their
// sharp silhouette lighting over the shared hillside paint.
export function frontierRock(material: MeshLambertMaterial) {
  const compile = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer)
    shader.vertexShader = 'varying vec3 vBank;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvBank = position;')
    shader.fragmentShader = 'varying vec3 vBank;\n' + shader.fragmentShader.replace(
      '#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      {
        vec3 face = normalize(cross(dFdx(vBank), dFdy(vBank)) + vec3(0., .000001, 0.));
        float rock = 1. - smoothstep(.72, .96, abs(face.y));
        normal = normalize(mix(normal, mat3(viewMatrix) * face, .67 * rock));
        // The regional atlas already carries the rock colour and joints.
      }`)
  }
  material.customProgramCacheKey = () => key + '|bank'
}

import { streamGround, stoneBridge, streamWater } from './stream-bed'
import * as THREE from 'three'
import type { Track } from '@terrae/engine/simulation'
import { rideModel } from './world-model'
import type { OpenWorldApi } from './open-world-landscape'

export const BRIDGE_M = 4352
const MILL_X = -1020
const level = (x: number) => 209.1 - (x + 1057) * .039
export function channel(x: number) {
  const d = x + 1057
  return 1604.6 - 24 * Math.tanh(d / 10) + 3.4 * Math.sin(d / 11) - Math.max(0, d - 45) * .63
}
const width = (x: number) => 5.3 + .8 * Math.cos(x * .24) + 2.3 * Math.exp(-(((x - MILL_X) / 14) ** 2))
const near = (x: number, z: number) => x >= -1175 && x <= -937.5 && z >= 1512.5 && z <= 1662.5
export const beckCell = (x: number, z: number) => near(x + 6.25, z + 6.25)
export const inBeck = (x: number, z: number) => near(x, z) &&
  (Math.abs(z - channel(x)) < width(x) + 5 || Math.hypot(x - MILL_X, z - channel(MILL_X) + 12) < 16)

// Cut only downward from the road-safe ground. Fade to the exact shared
// coarse edges on all four sides so neighbouring tiles remain watertight.
export function beckHeight(x: number, z: number, ground: number) {
  if (!near(x, z)) return ground
  const side = Math.abs(z - channel(x)) - width(x)
  const mix = THREE.MathUtils.smoothstep(Math.min(x + 1175, -937.5 - x, z - 1512.5, 1662.5 - z), 0, 20)
  const gravel = .11 * Math.sin(x * 2.4 + z) + .13 * Math.sin(x + z * 2.1)
  const bank = level(x) + Math.max(-1.3, side * .56) + gravel
  return ground + Math.min(0, bank - ground) * mix
}

export function beckGround(root: THREE.Group, land: THREE.MeshLambertMaterial, coarse: (x: number, z: number) => number,
  paint: (x: number, z: number, y: number, slope: number, out: THREE.Color) => void,) {
  return streamGround(-1175, 1512.5, 'Mill Beck banks', level, beckHeight, root, land, coarse, paint)
}

export function bridgeGeometry(track: Track) {
  return stoneBridge(track, BRIDGE_M, 1)
}

export function millBeck(root: THREE.Group, track: Track, hero: THREE.MeshLambertMaterial, prop: OpenWorldApi['prop']) {
  const bridge = new THREE.Mesh(bridgeGeometry(track), hero)
  bridge.name = 'Mill Beck Bridge'
  bridge.userData.caster = true
  const x = MILL_X
  const z = channel(x)
  const y = level(x)
  prop('beck-mill', x, y + 2.6, z - 11.6, 1, 1, 1, '#ffffff')
  const wheel = new THREE.Mesh(rideModel('beck-wheel'), hero)
  wheel.position.set(x - 3, y + 2.74, z - 6.35)
  wheel.name = 'Mill wheel'
  const { river, flow, material } = streamWater(-1169, level, channel, width)
  river.name = 'Mill Beck'
  root.add(bridge, wheel, river)
  return {
    update(px: number, pz: number, dt: number) {
      const d = Math.hypot(x - px, z - pz)
      bridge.visible = d < 710
      river.visible = d < 660
      wheel.visible = d < 425
      flow.value += dt
      wheel.rotation.z = flow.value * .37
    },
    dispose() { material.dispose() },
  }
}

/** Wisps pick out the floor of a hollow at low sun. Keep them distant
 * so they never wash over the bike, nearby signs or the next bend. */
export function daleMist(
  root: THREE.Group, height: (x: number, z: number) => number,
  anchors = [[-1280, 1640], [-907, 1570], [-516, 1490], [205, -920], [-1290, 427], [790, -1270], [320, 1190], [3080, 1770]],
  lift = 1.4, daylight = 0,
) {
  const geometry = new THREE.PlaneGeometry()
  const seconds = { value: 0 }
  const opacity = { value: 0 }
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { seconds, opacity },
    vertexShader: `
      uniform float seconds;
      varying vec2 offset;
      varying float air;
      void main() {
        vec4 v = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.);
        float phase = instanceMatrix[3].x * .08;
        air = smoothstep(120., 340., -v.z) * (1.-smoothstep(940.,1900.,-v.z));
        v.x += position.x * instanceMatrix[0].x + 14. * sin(seconds*.08 + phase);
        v.y += position.y * instanceMatrix[1].y;
        offset = position.xy * 2.;
        gl_Position = projectionMatrix * v;
      }
    `,
    fragmentShader: `
      varying vec2 offset;
      varying float air;
      uniform float opacity;
      void main() {
        float a = max(0., 1.-dot(offset,offset));
        gl_FragColor = vec4(.66,.73,.83,opacity * air * a*a);
        #include <colorspace_fragment>
      }
    `,
  })
  const mist = new THREE.InstancedMesh(geometry, material, anchors.length * 5)
  mist.name = 'Valley mist'
  mist.frustumCulled = false
  mist.userData.lookSkip = true
  const m = new THREE.Matrix4()
  anchors.forEach(([x, z], i) => {
    for (let j = 0; j < 5; j++) {
      const px = x + 84 * Math.sin(i + j * 2)
      const pz = z + 50 * Math.cos(i + j * 3)
      m.makeScale(245 + j * 26, 19 + j * 5, 1)
      m.setPosition(px, height(px, pz) + lift, pz)
      mist.setMatrixAt(i * 5 + j, m)
    }
  })
  root.add(mist)
  return {
    update(dt: number, sun: number) {
      seconds.value += dt
      opacity.value = daylight + .19 * (1 - THREE.MathUtils.smoothstep(sun, 10, 39))
      mist.visible = opacity.value > .005
    },
    dispose() {
      root.remove(mist)
      mist.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}

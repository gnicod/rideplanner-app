import { Group, InstancedMesh, Matrix4, PlaneGeometry, ShaderMaterial } from 'three'

// World x, z, pool radii and plume height. The mineral shelf and the
// steam sample the same ground, even when approaching from another road.
export const HOT_SPRINGS = [
  [-1865, 2365, 12, 9, 24],
  [-1810, 2424, 15, 11, 42],
  [-1750, 2353, 10, 8, 18],
  [451, 2361, 13, 9, 33],
  [505, 2400, 9, 7, 17],
] as const

export type Spring = readonly [number, number, number, number, number]

export function springSteam(root: Group, height: (x: number, z: number) => number, extra: Spring[] = [], iceland = true) {
  const pools = iceland ? [...HOT_SPRINGS, ...extra] : extra
  const clock = { value: 0 }
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { clock },
    vertexShader: `
      uniform float clock;
      varying vec2 offset;
      varying float density;
      void main() {
        float phase = instanceMatrix[0].x;
        float height = instanceMatrix[1].y;
        float age = fract(clock * .095 + phase);
        float roll = sin(6.283 * phase * 7. + clock * .45);
        vec3 p = instanceMatrix[3].xyz;
        p.y += height * age;
        p.x += age * (height * age * .43 + 4. * roll);
        p.z += age * (height * .27 * sin(age * 8. + phase * .9) + 6. * cos(phase * 52. + clock * .36));
        vec4 v = modelViewMatrix * vec4(p, 1.);
        float size = (3.2 + height * age * .42) * (1. + .33 * roll);
        v.xy += position.xy * vec2(size, size * 1.27);
        offset = position.xy * 2.;
        density = smoothstep(0., .09, age) * (1.-smoothstep(.34, 1., age));
        density *= smoothstep(3., 12., -v.z) * (1.-smoothstep(370., 650., -v.z));
        gl_Position = projectionMatrix * v;
      }
    `,
    fragmentShader: `
      varying vec2 offset;
      varying float density;
      void main() {
        float a = max(0., 1. - dot(offset, offset));
        gl_FragColor = vec4(.9, .955, 1., .33 * a * a * density);
        #include <colorspace_fragment>
      }
    `,
  })
  const count = 23
  const mesh = new InstancedMesh(new PlaneGeometry(), material, pools.length * count)
  mesh.name = 'Spring steam'
  mesh.userData.lookSkip = true
  mesh.frustumCulled = false
  const m = new Matrix4()
  pools.forEach(([x, z, , , h], i) => {
    const y = height(x, z) + .91
    for (let j = 0; j < count; j++) {
      m.makeScale(j / count + i * .319, h, 1).setPosition(x, y, z)
      mesh.setMatrixAt(i * count + j, m)
    }
  })
  root.add(mesh)
  return {
    update(x: number, z: number, time: number) {
      mesh.visible = pools.some(([px, pz]) => (x - px) ** 2 + (z - pz) ** 2 < 700 ** 2)
      clock.value = time
    },
    dispose() {
      mesh.geometry.dispose()
      material.dispose()
    },
  }
}

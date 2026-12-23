import * as THREE from 'three'
import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'
import { rideModel } from './world-model'
// A 19 by 12 patch of terrain cells on the 12.5 m grid, subdivided
// tenfold. Sample the rendered triangles when seating the bankside props.
export function streamGround(
  x0: number, z0: number, name: string, level: (x: number) => number,
  carve: (x: number, z: number, ground: number) => number,
  root: THREE.Group, land: THREE.MeshLambertMaterial, coarse: (x: number, z: number) => number,
  paint: (x: number, z: number, y: number, slope: number, out: THREE.Color) => void,
) {
  const pitch = 1.25
  const g = new THREE.PlaneGeometry(237.5, 150, 190, 120)
  const p = g.getAttribute('position')
  const colours = new Float32Array(p.count * 3)
  const c = new THREE.Color()
  const shingle = new THREE.Color('#a5987c')
  for (let i = 0; i < p.count; i++) {
    const x = x0 + 118.75 + p.getX(i), z = z0 + 75 - p.getY(i)
    const y = carve(x, z, coarse(x, z))
    p.setXYZ(i, x, y, z)
    paint(x, z, y, 0, c)
    c.lerp(shingle, 1 - THREE.MathUtils.smoothstep(y - level(x), .2, 1.3)).toArray(colours, 3 * i)
  }
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  g.computeVertexNormals()
  const mesh = new THREE.Mesh(g, land)
  mesh.receiveShadow = true
  mesh.name = name
  root.add(mesh)
  function height(x: number, z: number) {
    if (x < x0 || z < z0 || x > x0 + 237.5 || z > z0 + 150) return coarse(x, z)
    const u = (x - x0) / pitch, v = (z - z0) / pitch
    const a = Math.min(189, Math.floor(u)), b = Math.min(119, Math.floor(v))
    const i = b * 191 + a, f = u - a, h = v - b
    return f + h <= 1
      ? p.getY(i) * (1 - f - h) + p.getY(i + 1) * f + p.getY(i + 191) * h
      : p.getY(i + 192) * (f + h - 1) + p.getY(i + 191) * (1 - f) + p.getY(i + 1) * (1 - h)
  }
  return { mesh, height }
}

export function stoneBridge(track: Track, station: number, width: number) {
  const g = rideModel('beck-bridge')
  const pos = g.getAttribute('position')
  // Keep the road and the trainer profile unchanged. Every stone follows
  // the existing bend and the crown is supplied by the normal road mesh.
  for (let i = 0; i < pos.count; i++) {
    const s = station + pos.getX(i)
    const p = trackAt(track, s)
    const [tx, tz] = tangentAt(track, s)
    const offset = pos.getZ(i) * width
    pos.setXYZ(i, p.x - tz * offset, p.y + pos.getY(i), p.z + tx * offset)
  }
  g.computeVertexNormals()
  return g
}

export function streamWater(
  start: number, level: (x: number) => number, channel: (x: number) => number,
  width: (x: number) => number, glacial = false,
) {
  const water = new THREE.PlaneGeometry(1, 1, 178, 8)
  const pos = water.getAttribute('position')
  const colours = new Float32Array(pos.count * 3)
  const stone = new THREE.Color(glacial ? '#a5e3d9' : '#84aca2')
  const pool = new THREE.Color(glacial ? '#2b97a5' : '#275866')
  const c = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    const u = start + (pos.getX(i) + .5) * 224
    const v = -pos.getY(i) * 2
    pos.setXYZ(i, u, level(u), channel(u) + v * (width(u) + 2))
    c.copy(pool).lerp(stone, v * v).multiplyScalar(.78 + .13 * Math.sin(u * .46 + v * 3))
    c.toArray(colours, 3 * i)
  }
  water.computeVertexNormals()
  water.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  const flow = { value: 0 }
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#163342' })
  material.onBeforeCompile = shader => {
    shader.uniforms.seconds = flow
    shader.vertexShader = 'varying vec2 stream;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nstream = uv;')
    shader.fragmentShader = 'uniform float seconds; varying vec2 stream;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float ripple = sin(stream.x*702. - seconds*3. + sin(stream.y*37.));
      float eddy = sin(stream.y*84. + 2.*sin(stream.x*98. - seconds));
      diffuseColor.rgb += vec3(.36,.44,.49)*smoothstep(.72,1.,ripple*eddy);
    `)
  }
  const river = new THREE.Mesh(water, material)
  return { river, flow, material }
}

import * as THREE from 'three'
import { expect, it } from 'vitest'
import { pavementSection } from './tour-roadside'
import { crowdSurface, supporter } from './spectator'
import { villageLife } from './village-life'
import { supporterFabric } from './supporter-fabric'

it('intersects only the rendered pavement top in either direction of travel', () => {
  for (const yaw of [-2.4, 0, 1.33])
    for (const pitch of [-0.23, 0, 0.19]) {
      const box = { x: -51, y: 410, z: 234, yaw, pitch, height: 0.28, length: 6.06, width: 5.75 }
      const height = pavementSection(box)
      const matrix = new THREE.Matrix4()
        .makeRotationFromEuler(new THREE.Euler(0, yaw, pitch))
        .setPosition(box.x, box.y, box.z)
      for (const along of [-3.04, -3.029, 0, 3.029, 3.04])
        for (const across of [-2.88, -2.87, 0, 2.87, 2.88]) {
          const p = new THREE.Vector3(along, box.height / 2, across).applyMatrix4(matrix)
          if (Math.abs(along) > box.length / 2 || Math.abs(across) > box.width / 2)
            expect(height(p.x, p.z)).toBeUndefined()
          else expect(height(p.x, p.z)).toBeCloseTo(p.y, 8)
        }
    }
})

it.each([true, false])('lights the cheeks and tapered limbs with unit normals, clapping %s', (clap) => {
  const source = supporter(clap)
  for (const row of [source, source.userData.frontRow, source.userData.backRow] as THREE.BufferGeometry[]) {
    const { position, normal, aPart } = row.attributes
    const n = new THREE.Vector3()
    let maxError = 0,
      cheeks = 0
    for (let i = 0; i < normal.count; i++) {
      n.fromBufferAttribute(normal, i)
      maxError = Math.max(maxError, Math.abs(n.length() - 1))
      if (
        aPart.getX(i) === 2 &&
        position.getY(i) > 1.5 && position.getY(i) < 1.65 &&
        Math.abs(n.y) > 0.05 &&
        Math.abs(n.y) < 0.98
      )
        cheeks++
    }
    expect(maxError).toBeLessThan(1e-5)
    expect(cheeks).toBeGreaterThan(0)
  }
  source.dispose()
})

it('keeps unrecognized shader bodies intact', () => {
  const sample = 'vec4 txT0 = texture2D(uTexTerrain, vFxW.xz * 0.036);'
  for (const shader of ['void main(){}', sample, sample + '} else {float fxTexWarm = txT0.b;'])
    expect(crowdSurface(shader)).toBe(shader)
})

it.each([true, false])('keeps ring lighting in the static paint buffers, clapping %s', (clap) => {
  const g = supporter(clap)
  const detail = g.userData.frontRow as THREE.BufferGeometry
  const { position, aPart, color } = detail.attributes
  expect(Object.keys(detail.attributes).sort()).toEqual(['aPart', 'color', 'normal', 'position'])
  const front: number[] = [], side: number[] = [], glass: number[] = []
  for (let i = 0; i < color.count; i++) {
    const y = position.getY(i)
    if (aPart.getX(i) === 1 && Math.abs(y - 1.283) < .001)
      (Math.abs(position.getX(i)) < .16 ? front : side).push(color.getX(i))
    if (aPart.getX(i) === 7) glass.push(color.getZ(i))
  }
  expect(front).toHaveLength(4)
  expect(side).toHaveLength(4)
  expect(Math.min(...front)).toBeGreaterThan(1.2 * Math.max(...side))
  expect(Math.max(...glass)).toBeGreaterThan(3 * Math.min(...glass))
  g.dispose()
})

it('keeps every style of crowd clothing free of terrain sampling', () => {
  const block = 'vec4 txT0 = texture2D(uTexTerrain, vFxW.xz * 0.036);\nfloat fxTexWarm = txT0.b;'
  const shader = crowdSurface('if (day) { ' + block + ' } else { ' + block + ' }')
  expect(shader).not.toContain('uTexTerrain')
  expect(shader.match(/float fxTexMac/g)).toHaveLength(2)
})

it.each([true, false])('keeps the painted crowd details attached to the head, clapping %s', (clap) => {
  const g = supporter(clap)
  const { position, aPart, color, normal } = (g.userData.frontRow as THREE.BufferGeometry).attributes
  const cheeks: number[] = [], front: number[] = [], back: number[] = []
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i), z = position.getZ(i)
    if (aPart.getX(i) === 2 && Math.abs(y - 1.535) < .001)
      cheeks.push(color.getX(i) / color.getY(i))
    if (aPart.getX(i) !== (clap ? 4 : 3)) continue
    if (clap) {
      if (z < -.15) front.push(y)
      if (z > .04) back.push(y)
    } else if (normal.getY(i) > .95 && y < 1.7) {
      if (z < -.25) front.push(y)
      if (z > -.12) back.push(y)
    }
  }
  expect(Math.max(...cheeks)).toBeGreaterThan(1.2 * Math.min(...cheeks))
  expect(front.length).toBeGreaterThan(0)
  expect(back.length).toBeGreaterThan(0)
  expect(Math.min(...front)).toBeGreaterThan(Math.min(...back) + .015)
  g.dispose()
})

it.each([true, false])('keeps the shorts under the shirt in all three rows, clapping %s', (clap) => {
  const g = supporter(clap)
  for (const row of [g, g.userData.frontRow, g.userData.backRow] as THREE.BufferGeometry[]) {
    const { position, aPart } = row.attributes
    const points = (part: number) => Array.from({ length: position.count }, (_, i) => i)
      .filter(i => aPart.getX(i) === part && position.getY(i) > .7)
      .map(i => new THREE.Vector3().fromBufferAttribute(position, i))
    const shirt = points(1), shorts = points(5)
    const hem = Math.min(...shirt.map(v => v.y))
    // At every corner above the hem, a horizontal ray from inside
    // the waist must meet the jersey beyond the shorts.
    const index = row.index
    const vertex = (i: number) => new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(i) : i)
    const waist = shorts.filter(p => p.y > hem)
    expect(waist.length).toBeGreaterThan(0)
    for (const point of waist) {
      const centre = new THREE.Vector3(0, point.y, 0)
      const ray = new THREE.Ray(centre, point.clone().sub(centre).normalize())
      const hit = new THREE.Vector3()
      let covered = false
      for (let i = 0; i < (index?.count ?? position.count); i += 3) {
        if (aPart.getX(index ? index.getX(i) : i) !== 1) continue
        if (ray.intersectTriangle(vertex(i), vertex(i + 1), vertex(i + 2), false, hit) &&
            hit.distanceTo(centre) > point.distanceTo(centre)) {
          covered = true
          break
        }
      }
      expect(covered).toBe(true)
    }
  }
  g.dispose()
})

it.each([true, false])('fits the chest stripe, waistband and collar to the bent shirt, clapping %s', (clap) => {
  const shape = supporter(clap)
  const detail = shape.userData.frontRow as THREE.BufferGeometry
  const { position, aPart } = detail.attributes
  const index = detail.index!
  const points = Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i))
  const origin = new THREE.Vector3()
  const ray = new THREE.Ray()
  const hit = new THREE.Vector3()
  let checked = 0
  for (let i = 0; i < points.length; i++) {
    if (aPart.getX(i) !== 6) continue
    const point = points[i]
    origin.set(0, point.y, 0)
    ray.set(origin, point.clone().sub(origin).normalize())
    let radius = 0
    for (let k = 0; k < index.count; k += 3) {
      const a = index.getX(k)
      if (aPart.getX(a) !== 1 || points[a].y < .8) continue
      if (ray.intersectTriangle(points[a], points[index.getX(k + 1)], points[index.getX(k + 2)], false, hit))
        radius = Math.max(radius, origin.distanceTo(hit))
    }
    const gap = origin.distanceTo(point) - radius
    expect(gap).toBeGreaterThan(.001)
    expect(gap).toBeLessThan(.008)
    checked++
  }
  expect(checked).toBe(48)
  shape.dispose()
})

it.each([true, false])('lights the outer shorts seams and shades the inner folds, clapping %s', (clap) => {
  const shape = supporter(clap)
  for (const mesh of [shape, shape.userData.frontRow, shape.userData.backRow]) {
    const { aPart, normal, position, color } = mesh.attributes
    for (const side of [-1, 1]) {
      const inner: number[] = [], outer: number[] = []
      for (let i = 0; i < position.count; i++) {
        if (aPart.getX(i) !== 5 || position.getY(i) > .6 || Math.abs(normal.getY(i)) > .8) continue
        // Pair each side of the hem with its own leg, even when the
        // stance puts a corner slightly across the centre line.
        const centre = (clap ? -.035 : .031) + side * .126
        if (Math.abs(position.getX(i) - centre) > .102) continue
        const n = normal.getX(i) * side
        if (n > .35) outer.push(color.getZ(i))
        if (n < -.35) inner.push(color.getZ(i))
      }
      expect(outer.length).toBeGreaterThan(0)
      expect(inner.length).toBeGreaterThan(0)
      expect(Math.min(...outer)).toBeGreaterThan(Math.max(...inner))
    }
  }
  shape.dispose()
})

it('joins the clapping arms at a smooth, open elbow in every row', () => {
  const shape = supporter(true)
  for (const row of [shape, shape.userData.frontRow, shape.userData.backRow] as THREE.BufferGeometry[]) {
    const { position, normal, aPart } = row.attributes
    const index = row.index
    const read = (i: number) => index ? index.getX(i) : i
    const at = (i: number) => new THREE.Vector3().fromBufferAttribute(position, i)
    const upper = new Set<string>(), lower = new Set<string>()
    let agreement = 1
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      const corners = [read(i), read(i + 1), read(i + 2)]
      if (aPart.getX(corners[0]) !== -2 || corners.every(k => position.getZ(k) < -.31)) continue
      const [a, b, c] = corners.map(at)
      const face = b.sub(a).cross(c.sub(a)).normalize()
      const mean = new THREE.Vector3()
      for (const k of corners) mean.add(new THREE.Vector3().fromBufferAttribute(normal, k))
      agreement = Math.min(agreement, face.dot(mean.normalize()))
      const ring = corners.some(k => position.getZ(k) < -.31) ? lower : upper
      for (const k of corners) ring.add(at(k).toArray().join(','))
    }
    // Both sides of the elbow share the complete ring, even on the
    // unindexed shadow source. Reject inverted faces in the crease.
    expect([...lower].filter(p => upper.has(p))).toHaveLength(row === shape ? 8 : row === shape.userData.frontRow ? 14 : 6)
    expect(agreement).toBeGreaterThan(.55)
  }
  shape.dispose()
})

it('keeps garment relief inside each panel and a fastener only on the zipped version', () => {
  const tile = supporterFabric()
  try {
    expect(tile.format).toBe(THREE.RedFormat)
    expect(tile.generateMipmaps).toBe(true)
    const { data: pixels, width, height } = tile.image
    if (!pixels) throw Error('Expected supporter fabric pixels')
    expect([width, height]).toEqual([256, 128])
    let min = 255, max = 0, differences = 0
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width / 2; i++) {
        const a = pixels[j * width + i], b = pixels[j * width + 128 + i]
        if (a !== b) {
          differences++
          expect(Math.abs(i - 63.5)).toBeLessThan(4)
        }
        min = Math.min(min, a)
        max = Math.max(max, a)
      }
      expect(pixels[j * width + 127]).toBe(180)
      expect(pixels[j * width + 128]).toBe(180)
    }
    expect(differences).toBeGreaterThan(300)
    expect(min).toBeLessThan(125)
    expect(max).toBeGreaterThan(202)
  } finally {
    tile.dispose()
  }
})

it('shares one fabric map across poses, keeps it out of the sun pass and releases it with the village', () => {
  const stage = villageLife(new THREE.Group())
  const base = new THREE.MeshLambertMaterial({ vertexColors: true })
  const shader = (material: THREE.Material) => {
    const sh = { ...THREE.ShaderLib.lambert, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms
    material.onBeforeCompile(sh, {} as THREE.WebGLRenderer)
    return sh
  }
  let released = 0
  try {
    const cheer = stage.material('cheering', base)
    const clap = stage.material('clapping', base)
    const first = shader(cheer)
    const map = first.uniforms.shirtFolds.value as THREE.DataTexture
    map.addEventListener('dispose', () => released++)
    expect(shader(clap).uniforms.shirtFolds.value).toBe(map)
    expect(first.fragmentShader).toContain('textureGrad(shirtFolds')
    expect(shader(cheer.userData.crowdDepth).uniforms.shirtFolds).toBeUndefined()
    expect(released).toBe(0)
  } finally {
    stage.dispose()
    base.dispose()
  }
  expect(released).toBe(1)
})

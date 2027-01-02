import { describe, expect, it } from 'vitest'
import { makeToon, snowy } from '@terrae/engine/scene-kit'
import { ShaderLib, type WebGLProgramParametersWithUniforms, type WebGLRenderer, BufferGeometry, Color, Float32BufferAttribute, LinearMipmapLinearFilter, Matrix4, RGBAFormat, RepeatWrapping, Vector3 } from 'three'
import { branchTile } from '../../packages/terrae-worlds/src/shared-scene/branch-tile'
import { models } from '../../packages/terrae-worlds/src/shared-scene/world-model'
import { groveModel, vergePlant } from '../../packages/terrae-worlds/src/shared-scene/grove-model'
import { Stage, livingMaterial } from '../../packages/terrae-worlds/src/shared-scene/living-stage'
import { stageTree, treeModel } from '../../packages/terrae-worlds/src/shared-scene/tree-models'
import { canopyPair, crownTips, paintCrown, tintStand, weatherSpruce } from '../../packages/terrae-worlds/src/shared-scene/canopy-light'

describe('Regional vegetation', () => {
  it.each(['parasol', 'cypress', 'oak'] as const)('wraps paint around %s crowns without stretching the bark', name => {
    for (const tree of [treeModel(name), groveModel(name)]) {
      const { position, normal } = tree.attributes
      const xyz = position.array.slice()
      const normals = normal.array.slice()
      const indices = tree.index!.array.slice()
      paintCrown(tree)
      const leaf = tree.attributes.aLeaf
      const uv = leaf.array.slice()
      paintCrown(tree)
      expect(tree.attributes.aLeaf.array).toEqual(uv)
      expect(tree.index!.array).toEqual(indices)
      expect(position.array).toEqual(xyz)
      expect(normal.array).toEqual(normals)
      for (let i = 0; i < leaf.count; i++) {
        if (leaf.getX(i)) continue
        expect(leaf.getY(i)).toBeCloseTo(position.getX(i) * 1.63 + position.getZ(i) * .92)
        expect(leaf.getZ(i)).toBeCloseTo(position.getY(i) * .095)
      }
      const vertex = (i: number) => new Vector3().fromBufferAttribute(position, i)
      let surface = 0, distorted = 0
      for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i], b = indices[i + 1], c = indices[i + 2]
        if (!leaf.getX(a) || !leaf.getX(b) || !leaf.getX(c)) continue
        const base = vertex(a)
        const area = vertex(b).sub(base).cross(vertex(c).sub(base)).length()
        const paint = Math.abs(
          (leaf.getY(b) - leaf.getY(a)) * (leaf.getZ(c) - leaf.getZ(a))
          - (leaf.getZ(b) - leaf.getZ(a)) * (leaf.getY(c) - leaf.getY(a)),
        )
        surface += area
        if (!(paint >= .09 * area && paint <= .6 * area)) distorted += area
      }
      expect(surface).toBeGreaterThan(0)
      expect(distorted / surface).toBeLessThan(.02)
      tree.dispose()
    }
  })

  it.each(['shrub', 'hedge', 'garrigue', 'birch', 'tropical'] as const)('paints and shapes %s leaves without detaching the wood or reversing a face', name => {
    const original = groveModel(name)
    const plant = vergePlant(name)
    const { position, color, aLeaf } = plant.attributes
    const base = original.attributes
    expect(plant.index!.array).toEqual(original.index!.array)
    expect(position.count).toBeLessThan(plant.index!.count / 4)
    expect(crownTips(plant)).toBeUndefined()
    const before = new Vector3()
    const after = new Vector3()
    let shoots = 0
    for (let i = 0; i < position.count; i++) {
      before.fromBufferAttribute(base.position, i)
      after.fromBufferAttribute(position, i)
      expect(aLeaf.getX(i)).toBe(base.aCrown.getX(i))
      if (aLeaf.getX(i)) {
        expect(after.y).toBeGreaterThan(0)
        expect(Math.abs(after.x)).toBeLessThanOrEqual(Math.abs(before.x))
        expect(Math.abs(after.z)).toBeLessThanOrEqual(Math.abs(before.z))
        if (after.y !== before.y) shoots++
      } else {
        expect(after).toEqual(before)
        expect(after.fromBufferAttribute(color, i)).toEqual(before.fromBufferAttribute(base.color, i))
      }
    }
    expect(shoots).toBeGreaterThan(60)
    for (const attr of [aLeaf, color, plant.attributes.normal])
      expect(attr.array.every(Number.isFinite)).toBe(true)
    const face = (g: BufferGeometry, i: number) => {
      const vertex = (j: number) => new Vector3().fromBufferAttribute(g.attributes.position, g.index!.getX(i + j))
      const a = vertex(0)
      return vertex(1).sub(a).cross(vertex(2).sub(a)).normalize()
    }
    for (let i = 0; i < plant.index!.count; i += 3)
      expect(face(plant, i).dot(face(original, i))).toBeGreaterThan(.5)
    original.dispose()
    plant.dispose()
  })

  it('keeps every exported triangle, its winding and its face pigment across ink seams', () => {
    for (const name of [
      'fir',
      'fir-far',
      'spruce',
      'jura-spruce',
      'beech',
      'arolla',
      'wind-larch',
      'broadleaf',
      'poplar',
      'holm-oak',
      'shrub',
      'hedge',
      'palm',
      'parasol',
      'parasol-far',
      'olive',
      'cypress',
      'blooms',
      'garrigue',
      'garrigue-far',
      'dwarf-pine',
    ] as const) {
      const g = groveModel(name)
      const { p, f, c } = models[name]
      const inks = c.map((hex) => new Color('#' + hex).toArray())
      const { position, normal, color } = g.attributes
      expect(g.index!.count).toBe((f.length / 4) * 3)
      expect(position.count).toBeLessThan(g.index!.count)
      // Compare against the raw Blender face list, including any seam duplicates.
      for (let i = 0; i < g.index!.count; i++) {
        const face = 4 * Math.floor(i / 3)
        const v = g.index!.getX(i)
        const orig = f[face + (i % 3)]
        for (let a = 0; a < 3; a++) {
          if (
            position.array[v * 3 + a] !== Math.fround(p[orig * 3 + a]) ||
            color.array[v * 3 + a] !== Math.fround(inks[f[face + 3]][a])
          ) {
            throw new Error('Changed corner ' + i + ' on ' + name)
          }
        }
      }
      expect(Array.from(normal.array).every(Number.isFinite)).toBe(true)
      g.dispose()
    }
  })
  it('shapes the course fir with the same treatment even when the lower fan comes first', () => {
    const tree = groveModel('fir')
    const { position, aCrown } = tree.attributes
    tree.computeBoundingBox()
    const top = tree.boundingBox!.max.y
    const start = position.array.slice()
    const index = tree.index!.array.slice()
    weatherSpruce(tree)
    expect(tree.index!.array).toEqual(index)
    expect(tree.boundingBox!.max.y).toBe(top)
    expect(tree.boundingSphere!.radius).toBeGreaterThan(0)
    let changed = 0
    for (let i = 0; i < position.count; i++) {
      const before = start.slice(3 * i, 3 * i + 3)
      const after = position.array.slice(3 * i, 3 * i + 3)
      if (!aCrown.getX(i)) expect(after).toEqual(before)
      else if (after.some((x, j) => x !== before[j])) changed++
    }
    expect(changed).toBeGreaterThan(60)
    tree.dispose()
  })

  it.each(['silver-fir', 'fir', 'wind-larch', 'larch', 'jura-spruce'] as const)(
    'preserves the root, apex, bark and triangle count for %s',
    (name) => {
      const g = treeModel(name)
      const indices = g.index!.array.slice()
      const { position: p, color: c, aCrown: crown } = g.attributes
      const xyz = p.array.slice()
      const bark = c.array.slice()
      g.computeBoundingBox()
      const top = g.boundingBox!.max.y
      weatherSpruce(g)
      expect(g.index!.array).toEqual(indices)
      const normal = g.attributes.normal
      for (let i = 0; i < normal.count; i++) {
        if (crown.getX(i)) expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeCloseTo(1, 4)
      }
      paintCrown(g)
      const dye = c.array.slice()
      paintCrown(g)
      expect(c.array).toEqual(dye)
      expect(g.boundingBox!.max.y).toBe(top)
      expect(p.array).not.toEqual(xyz)
      for (let i = 0; i < crown.count; i++) {
        if (crown.getX(i)) continue
        expect(p.array.slice(i * 3, i * 3 + 3)).toEqual(xyz.slice(i * 3, i * 3 + 3))
        expect(c.array.slice(i * 3, i * 3 + 3)).toEqual(bark.slice(i * 3, i * 3 + 3))
      }
      g.dispose()
    },
  )
  it('uses the same mip-filtered light pattern in independently disposable tree materials', () => {
    const a = branchTile(), b = branchTile()
    expect(a).not.toBe(b)
    expect(a.format).toBe(RGBAFormat)
    expect(a.generateMipmaps).toBe(true)
    expect(a.minFilter).toBe(LinearMipmapLinearFilter)
    expect([a.wrapS, a.wrapT]).toEqual([RepeatWrapping, RepeatWrapping])
    const pixels = a.image.data, other = b.image.data
    if (!(pixels instanceof Uint8Array && other instanceof Uint8Array)) throw Error('Expected packed branch paint')
    expect(a.userData.branchPaint).toBe(true)
    expect(pixels.byteLength).toBe(256 * 256 * 4)
    for (let channel = 0; channel < 4; channel++) {
      const field = pixels.filter((_, i) => i % 4 === channel)
      expect(field.some(v => v < 100)).toBe(true)
      expect(field.some(v => v > 150)).toBe(true)
    }
    expect(pixels.some(v => v < 70)).toBe(true)
    expect(pixels.some(v => v > 200)).toBe(true)
    expect(pixels.every((v, i) => v === other[i])).toBe(true)
    pixels[0] = 0
    a.dispose()
    expect(other[0]).toBeGreaterThan(0)
    b.dispose()
  })

  it('separates street tree leaves from fir needles while retaining similar light at a distance', () => {
    const leaves = branchTile('broadleaf'), fir = branchTile()
    const rounded = leaves.image.data, pointed = fir.image.data
    if (!(rounded instanceof Uint8Array && pointed instanceof Uint8Array)) throw Error('Expected packed branch paint')
    const a = rounded.filter((_, i) => i % 4 === 3), b = pointed.filter((_, i) => i % 4 === 3)
    expect(leaves.format).toBe(RGBAFormat)
    expect(a.length).toBe(b.length)
    const mean = (pixels: Uint8Array) => pixels.reduce((sum, v) => sum + v, 0) / pixels.length
    expect(Math.abs(mean(a) - mean(b))).toBeLessThan(4)
    expect(a.filter((v, i) => Math.abs(v - b[i]) > 12).length).toBeGreaterThan(a.length / 2)
    leaves.dispose()
    fir.dispose()
  })

  it('unfolds both faces of each fir spray and keeps the original bark projection', () => {
    const tree = treeModel('silver-fir')
    const { position, aCrown } = tree.attributes
    const index = tree.index!.array.slice()
    weatherSpruce(tree)
    paintCrown(tree)
    const leaf = tree.attributes.aLeaf
    expect(leaf.itemSize).toBe(3)
    expect(tree.index!.array).toEqual(index)
    let sides = 0
    for (let j = 0; j < index.length; j += 3) {
      const a = index[j], b = index[j + 1], c = index[j + 2]
      expect(leaf.getX(a)).toBe(aCrown.getX(a))
      if (!leaf.getX(a)) {
        expect(leaf.getZ(a)).toBeCloseTo(position.getY(a) * .095)
        continue
      }
      const area = (leaf.getY(b) - leaf.getY(a)) * (leaf.getZ(c) - leaf.getZ(a))
                 - (leaf.getY(c) - leaf.getY(a)) * (leaf.getZ(b) - leaf.getZ(a))
      expect(Math.abs(area)).toBeGreaterThan(.001)
      sides++
    }
    expect(sides).toBeGreaterThan(300)
    const tips = crownTips(tree)!
    expect(tips.attributes.aLeaf.itemSize).toBe(4)
    for (let i = 0; i < tips.attributes.aLeaf.count; i++) expect(tips.attributes.aLeaf.getW(i)).toBeLessThan(0)
    tree.dispose()
    expect(crownTips(tree)).toBeUndefined()
    const oak = treeModel('oak')
    paintCrown(oak)
    expect(crownTips(oak)).toBeUndefined()
    oak.dispose()
  })

  it.each(['fir', 'silver-fir', 'wind-larch', 'jura-spruce'] as const)(
    'attaches each side spray to a %s bough without a break in the needle pattern',
    name => {
      const tree = treeModel(name)
      weatherSpruce(tree)
      const trunk = tree.attributes.aNeedles
      const { position: p } = tree.attributes
      const edges: [number, number][] = []
      const rims: [number, number, number][] = []
      let fringe = 0, spokes = 0
      const indices = tree.index!.array
      for (let j = 0; j < indices.length; j += 3) {
        const hub = indices[j]
        if (trunk.getZ(hub) > 0) {
          edges.push([hub, indices[j + 1]])
          rims.push([indices[j + 1], indices[j + 2], hub])
        }
      }
      paintCrown(tree)
      expect(tree.hasAttribute('aNeedles')).toBe(false)
      const { aLeaf: projection, color } = tree.attributes
      const { position, normal, aLeaf } = crownTips(tree)!.attributes
      expect(position.count).toBeGreaterThan(30)
      const start = new Vector3(), end = new Vector3(), joint = new Vector3()
      for (let j = 0; j < position.count; j++) {
        expect(start.fromBufferAttribute(normal, j).length()).toBeCloseTo(1, 5)
        expect(position.getY(j)).toBeGreaterThan(.119)
        if (j % 3 === 2) continue
        joint.fromBufferAttribute(position, j)
        const attached = ([hub, tip, axis = hub]: [number, number, number?]) => {
          if (p.getY(axis) !== -aLeaf.getW(j)) return false
          start.fromBufferAttribute(p, hub)
          end.fromBufferAttribute(p, tip)
          const u = joint.distanceTo(start) / end.distanceTo(start)
          if (u > 1 || start.lerp(end, u).distanceToSquared(joint) > 1e-10) return false
          expect(aLeaf.getY(j)).toBeCloseTo((1 - u) * projection.getY(hub) + u * projection.getY(tip), 5)
          expect(aLeaf.getZ(j)).toBeCloseTo((1 - u) * projection.getZ(hub) + u * projection.getZ(tip), 5)
          return true
        }
        if (edges.some(attached)) spokes++
        else {
          expect(rims.some(attached)).toBe(true)
          fringe++
        }
      }
      expect(spokes).toBeGreaterThan(20)
      expect(fringe).toBeGreaterThan(20)
      const deep = edges.filter(([i]) => trunk.getZ(i) === 1)
      expect(deep.length).toBeGreaterThan(0)
      for (const [hub] of deep) expect(color.getX(hub)).toBeLessThan(.45)
      tree.dispose()
    },
  )

  it.each([
    'fir', 'fir-far', 'parasol', 'parasol-far', 'spruce', 'beech', 'broadleaf', 'olive', 'holm-oak',
    'cypress', 'poplar', 'jura-spruce', 'arolla', 'wind-larch',
  ] as const)('grounds %s without moving foliage, opening seams or changing the mesh budget', name => {
    const raw = groveModel(name)
    const tree = groveModel(name, true)
    const old = raw.attributes
    const { position, normal, color, aCrown } = tree.attributes
    expect(tree.index!.array).toEqual(raw.index!.array)
    expect(aCrown.array).toEqual(old.aCrown.array)
    const original = new Vector3(), current = new Vector3()
    let roots = 0
    for (let i = 0; i < position.count; i++) {
      original.fromBufferAttribute(old.position, i)
      current.fromBufferAttribute(position, i)
      if (original.y >= 0 || aCrown.getX(i)) expect(current).toEqual(original)
      else {
        expect(current.y).toBe(original.y)
        const r = Math.hypot(original.x, original.z)
        if (r > .001) {
          expect(Math.hypot(current.x, current.z)).toBeGreaterThan(r)
          expect(color.getX(i)).toBeLessThan(old.color.getX(i))
          roots++
        }
      }
      if (aCrown.getX(i)) expect(current.fromBufferAttribute(color, i)).toEqual(original.fromBufferAttribute(old.color, i))
    }
    expect(roots).toBeGreaterThan(2)
    expect(normal.array.every(Number.isFinite)).toBe(true)
    tree.dispose()
    raw.dispose()
  })

  it('places each canopy vertex once, after local folding and before projection, fog and snow', () => {
    const tile = branchTile()
    const { leaves, solidLeaves } = canopyPair(makeToon(), tile)
    for (const material of [solidLeaves, leaves]) {
      snowy(material, .32, undefined, true)
      const shader = { ...ShaderLib.lambert, uniforms: {} } as unknown as WebGLProgramParametersWithUniforms
      material.onBeforeCompile(shader, {} as WebGLRenderer)
      const source = shader.vertexShader
      let last = -1
      for (const step of [
        'instanceColor.rgb', '#include <defaultnormal_vertex>', 'if (aLeaf.w < 0.)',
        'clamp(transformed.y', 'transformed = (instanceMatrix *', 'transformed.xz += windDir',
        '#undef USE_INSTANCING', '#include <project_vertex>', '#include <worldpos_vertex>',
        '#include <fog_vertex>', 'vSnowY = swW.y',
      ]) {
        const at = source.indexOf(step)
        expect(at, step).toBeGreaterThan(last)
        last = at
      }
      expect(source).toContain('vCsW = (modelMatrix * csWP).xz')
      material.dispose()
    }
    tile.dispose()
  })

  it('retains the exact world-space gust for a leaning, nonuniformly scaled tree', () => {
    const tree = new Matrix4()
      .makeRotationY(0.2)
      .multiply(new Matrix4().makeRotationZ(-0.14))
      .scale(new Vector3(1.3, 1.76, 0.94))
    const wind = new Vector3(0.003, 0, -0.008)
    const axes = [0, 1, 2].map((j) => new Vector3().setFromMatrixColumn(tree, j))
    const local = new Vector3().fromArray(axes.map((axis) => wind.dot(axis) / axis.lengthSq()))
    tree.setPosition(15, 2, -11)
    for (const point of [new Vector3(), new Vector3(-2, 5, .82), new Vector3(.1, 13, -.3)]) {
      const previous = point.clone().add(local).applyMatrix4(tree)
      const placed = point.clone().applyMatrix4(tree).add(wind)
      expect(previous.distanceTo(placed)).toBeLessThan(1e-10)
    }
    const palette = () => {
      const green = new Color('#386d4a')
      tintStand(green, tree, 'alps', 'summer')
      return green
    }
    expect(palette()).toEqual(palette())
    const before = palette()
    tree.setPosition(83, 0, 35)
    expect(palette()).not.toEqual(before)
  })
})

describe('Roadside performances', () => {
  function scene() {
    const site = {
      x: 0, y: 30, z: 0, dx: 1, dz: 0, s: 0, seed: 1,
      road: 'lake', scale: 'local', kind: 'gulls', region: 'norway',
    } as const
    const world = {
      def: { id: 'norway' } as ConstructorParameters<typeof Stage>[1]['def'],
      heightAt: () => 30, roads: new Map(),
      roadNear: () => ({ d: 30, y: 30, id: 'lake' }),
    }
    return new Stage(site, world, world.heightAt)
  }

  it('blends sky cover across the edge of a cell and favours the branch directly above', () => {
    const colour = (offset: number, cover: boolean) => {
      const g = new BufferGeometry()
      // The tree spans 12 metres, giving the height field a 1 m pitch.
      // Slide a fork past the edge of a cell beneath a fixed bough.
      const xyz = [offset,1,0, -6,1,-6, 6,1,6, -1,4,0, -1,4,.1, -.9,4,0]
      g.setAttribute('position', new Float32BufferAttribute(xyz, 3))
      g.setAttribute('color', new Float32BufferAttribute(xyz.map(() => 1), 3))
      g.setAttribute('normal', new Float32BufferAttribute(xyz.map((_, i) => i % 3 === 1 ? 1 : 0), 3))
      g.setAttribute('aCrown', new Float32BufferAttribute([1, 1, 1, +cover, +cover, +cover], 1))
      g.setIndex([0, 1, 2, 3, 4, 5])
      paintCrown(g)
      const green = g.attributes.color.getY(0)
      g.dispose()
      return green
    }
    const light = (x: number) => colour(x, true) / colour(x, false)
    expect(light(.49999)).toBeCloseTo(light(.50001), 4)
    expect(light(-1)).toBeLessThan(light(0))
  })

  it('cools a sheltered fork without changing its normal or its position', () => {
    const branch = (cover: boolean) => {
      const g = new BufferGeometry()
      const xyz = [0,1,0, -2,1,-1.8, 2,1,2, -.36,4,0, .36,4,0, 0,4,.36]
      g.setAttribute('position', new Float32BufferAttribute(xyz, 3))
      g.setAttribute('color', new Float32BufferAttribute(xyz.map(() => 1), 3))
      g.setAttribute('normal', new Float32BufferAttribute(xyz.map((_, i) => i % 3 === 1 ? 1 : 0), 3))
      g.setAttribute('aCrown', new Float32BufferAttribute([1, 1, 1, +cover, +cover, +cover], 1))
      g.setIndex([0, 1, 2, 3, 4, 5])
      paintCrown(g)
      return g
    }
    const a = branch(false), b = branch(true)
    for (const attr of ['position', 'normal', 'aLeaf']) expect(b.attributes[attr].array).toEqual(a.attributes[attr].array)
    const open = a.attributes.color, shaded = b.attributes.color
    expect(shaded.getY(0)).toBeLessThan(open.getY(0))
    expect(shaded.getZ(0) / shaded.getX(0)).toBeGreaterThan(open.getZ(0) / open.getX(0))
    a.dispose()
    b.dispose()
  })

  it.each(['cedar', 'spruce-snow', 'fig', 'judas'] as const)('uses the forest brush coordinates on static %s only', name => {
    const a = scene()
    a.bare = () => 1
    a.model(name, 0, 0, 0)
    expect(a.empty).toBe(true)
    a.bare = () => 0
    a.model(name, 0, 0, 0)
    const count = a.cursor / 3
    a.motion(1, 2, 3, .7, .4, 4, .31)
    a.model(name, 12, 0, 0)
    const g = a.finish(3)
    const { action, excursion, position, color, cue } = g.attributes
    expect(position.count).toBe(2 * count)
    const tree = stageTree(name)!
    expect(g.index!.count).toBe(tree.f.length / 4 * 6)
    const coords = new Set<number>()
    for (let i = 0; i < count; i++) {
      if (action.getZ(i) < 0) {
        expect(action.getZ(i)).toBe(name === 'cedar' || name === 'spruce-snow' ? -1 : -2)
        coords.add(excursion.getX(i))
      }
      const j = i + count
      if (action.getZ(j) !== 4 || excursion.getY(j) !== 2 || cue.getX(j) !== 3 ||
          color.getX(i) !== color.getX(j) || Math.abs(position.getX(j) - position.getX(i) - 12) > .00001)
        throw Error('A cached tree lost its own motion or placement')
    }
    expect(coords.size).toBeGreaterThan(30)
    g.dispose()
  })

  it('keeps lamps, transforms and water movement independent on repeated ferry placements', () => {
    const s = scene()
    s.glow = .35
    s.motion(1, 3, 4, 2, .5, 14)
    s.model('fjord-ferry', 0, 0, 0)
    const count = s.cursor / 3
    s.glow = .6
    s.motion(0, 0, 0, 0, 0, 18, 2)
    s.model('fjord-ferry', 10, 0, 5, 2, Math.PI / 2)
    const g = s.finish()
    const { position: p, action, excursion } = g.attributes
    let lamps = 0
    for (let i = 0; i < count; i++) {
      const j = i + count
      const lit = action.getY(i) > 1
      if (lit) lamps++
      if (Math.abs(action.getY(i) - (lit ? 1.15 : .35)) > .00001 ||
          Math.abs(action.getY(j) - (lit ? 1.15 : .6)) > .00001 ||
          action.getZ(i) !== 14 || action.getZ(j) !== 18 || action.getW(j) !== 2 ||
          excursion.getZ(i) !== 4 || excursion.getZ(j) !== 0 ||
          Math.abs(p.getX(j) - (10 + 2 * p.getZ(i))) > .00001)
        throw Error('Reused a previous placement')
    }
    expect(lamps).toBeGreaterThan(0)
    expect(lamps).toBeLessThan(count)
    const indices = g.index!
    for (let i = 0; i < indices.count / 2; i++)
      if (indices.getX(i) + count !== indices.getX(i + indices.count / 2)) throw Error('Triangle order changed')
    g.dispose()
  })

  it('borrows both forest textures and keeps the untextured shader available', () => {
    const needles = branchTile(), broadleaf = branchTile('broadleaf')
    const plain = livingMaterial().material
    const painted = livingMaterial(undefined, { needles, broadleaf }).material
    expect(plain.customProgramCacheKey()).not.toBe(painted.customProgramCacheKey())
    const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <opaque_fragment>' }
    painted.onBeforeCompile(shader as Parameters<typeof painted.onBeforeCompile>[0], {} as Parameters<typeof painted.onBeforeCompile>[1])
    expect(shader.uniforms.needles.value).toBe(needles)
    expect(shader.uniforms.broadleaf.value).toBe(broadleaf)
    expect(shader.fragmentShader).toContain('if(waterFrame.z>.5)')
    expect(shader.fragmentShader).toContain('texture2D(needles, waterFrame.xy)')
    plain.dispose()
    painted.dispose()
    needles.dispose()
    broadleaf.dispose()
  })
})

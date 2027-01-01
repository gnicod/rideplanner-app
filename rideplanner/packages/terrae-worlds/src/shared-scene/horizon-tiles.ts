import { Box3, BufferAttribute, BufferGeometry, DynamicDrawUsage, Frustum, Matrix4, Mesh, Vector3, type Group, type Material } from 'three'

// Distant tiles have a regular, immutable grid, one terrain material and
// positions already in map space. Stream their vertices into reusable slots.
// A camera cut changes only the index list. The near grid keeps its holes,
// finer band culling and its own draw. No change to the height sampler.
export type HorizonTile = { visible: boolean; release(): void }

type Slot = HorizonTile & {
  local: Box3
  bounds: Box3
  indices: Uint32Array
  depth: number
  centre: Vector3
  offset: number
}

function horizonPage(parent: Group, material: Material, side: number, capacity: number) {
  const vertices = side * side
  const stride = 6 * (side - 1) ** 2
  const slots: (Slot | undefined)[] = new Array(capacity).fill(undefined)
  const geometry = new BufferGeometry()
  const attributes = ['position', 'color', 'normal']
  for (const name of attributes) {
    const a = new BufferAttribute(new Float32Array(capacity * vertices * 3), 3).setUsage(DynamicDrawUsage)
    // The initial WebGL buffer creation uploads all slots in one go.
    a.onUpload(() => a.clearUpdateRanges())
    geometry.setAttribute(name, a)
  }
  const index = new BufferAttribute(new Uint32Array(capacity * stride), 1).setUsage(DynamicDrawUsage)
  index.onUpload(() => index.clearUpdateRanges())
  const visible: Slot[] = []
  const order: (Slot | undefined)[] = []
  geometry.setIndex(index)
  geometry.setDrawRange(0, 0)
  const page = new Mesh(geometry, material)
  page.matrixAutoUpdate = false
  page.receiveShadow = true
  page.renderOrder = .05
  page.name = 'Horizon terrain'
  const transform = new Matrix4()
  page.intersectsFrustum = view => {
    if (!page.matrixWorld.equals(transform)) {
      transform.copy(page.matrixWorld)
      for (const tile of slots) if (tile) tile.bounds.copy(tile.local).applyMatrix4(transform)
    }
    visible.length = 0
    // Match the near-to-far order Three uses for opaque terrain. The
    // order matters where the skirts overlap at equal depth.
    const forward = view instanceof Frustum ? view.planes[5].normal : undefined
    for (let i = 0; i < slots.length; i++) {
      const tile = slots[i]
      if (!tile?.visible || !view.intersectsBox(tile.bounds)) continue
      tile.depth = forward ? forward.dot(tile.bounds.getCenter(tile.centre)) : 0
      visible.push(tile)
    }
    visible.sort((a, b) => a.depth - b.depth)
    // Both resolutions can share one draw. A swapped tile can shift
    // everything after it, even when the visible count hasn't changed.
    let count = 0, offset = 0, first = index.count, end = 0
    for (const tile of visible) {
      if (order[count] !== tile || tile.offset !== offset) {
        order[count] = tile
        tile.offset = offset
        index.array.set(tile.indices, offset)
        first = Math.min(first, offset)
        end = offset + tile.indices.length
      }
      offset += tile.indices.length
      count++
    }
    if (end > first) {
      index.addUpdateRange(first, end - first)
      index.needsUpdate = true
    }
    order.length = count
    geometry.setDrawRange(0, offset)
    return count > 0
  }
  parent.add(page)
  let used = 0
  return {
    available: () => used < capacity,
    add(source: BufferGeometry) {
      const slot = slots.indexOf(undefined)
      const base = slot * vertices
      for (const name of attributes) {
        const a = geometry.attributes[name] as BufferAttribute
        a.array.set(source.attributes[name].array, base * 3)
        a.addUpdateRange(base * 3, source.attributes[name].array.length)
        a.needsUpdate = true
      }
      const indices = new Uint32Array(source.index!.count)
      for (let i = 0; i < indices.length; i++) indices[i] = source.index!.getX(i) + base
      if (!source.boundingBox) source.computeBoundingBox()
      const local = source.boundingBox!
      const tile: Slot = {
        visible: true, depth: 0, centre: new Vector3(), offset: -1, local, bounds: local.clone().applyMatrix4(transform), indices,
        release() {
          if (slots[slot] !== tile) return
          slots[slot] = undefined
          page.visible = --used > 0
        },
      }
      slots[slot] = tile
      used++
      page.visible = true
      return tile
    },
  }
}

export function horizonTiles(parent: Group, material: Material, side: number, capacity: number) {
  // A long seek can admit new tiles before the old ones are retired.
  // Never drop a tile when that happens. Reuse empty slots on later seeks.
  const pages: ReturnType<typeof horizonPage>[] = []
  return (source: BufferGeometry): HorizonTile => {
    let page = pages.find(p => p.available())
    if (!page) {
      page = horizonPage(parent, material, side, capacity)
      pages.push(page)
    }
    return page.add(source)
  }
}

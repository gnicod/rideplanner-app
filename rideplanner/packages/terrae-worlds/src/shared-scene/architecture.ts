import type { LandscapeStyle } from './landscape-style'
import * as THREE from 'three'
import { expandRideModel } from './world-model'
import architecture from './ride-architecture.json'

const { castello, 'stone-abbey': abbey, ...details } = architecture
export const ARCHITECTURE = {
  castello: () => expandRideModel('castello', castello),
  'stone-abbey': () => expandRideModel('stone-abbey', abbey),
}

export function hasJoinery(name: string): name is keyof typeof details {
  return Object.hasOwn(details, name)
}

// Add projecting stone trim and timberwork once per building type.
// Keep the original material, all vertex groups and the cached base
// geometry intact. The tile only switches the mesh on the existing draw.
export function detailedBuilding(name: keyof typeof details, base: THREE.BufferGeometry, style?: LandscapeStyle) {
  const kit = details[name]
  // These are the shutter paint and timber slots of the
  // Blender kit. Repaint once per model. Keep glass and stone separate.
  const palette = style && kit.c.map((ink) => {
    if (ink === '36625a' || ink === '3a6454' || ink === '34716b') {
      if (name === 'casa-blue') return '345e83'
      if (name === 'house') return ink
      return new THREE.Color('#' + style.trim).multiplyScalar(0.52).getHexString()
    }
    if (ink === '76422e' || ink === '693f2c') return style.bark
    return ink
  })
  const extra = expandRideModel(name, palette ? { ...kit, c: palette } : kit)
  // The light controller uses the pane number as a seed. Offset only the
  // new windows, so the existing rooms still light up at the same hour.
  const rooms = base.getAttribute('aPart')
  const panes = extra.getAttribute('aPart')
  if (panes && rooms) {
    let last = 0
    for (let i = 0; i < rooms.count; i++) {
      const room = rooms.getX(i)
      if (room > last && room < 90) last = room
    }
    for (let i = 0; i < panes.count; i++) {
      const room = panes.getX(i)
      if (room > 0 && room < 90) panes.setX(i, last + room)
    }
  }
  const result = new THREE.BufferGeometry()
  const count = extra.getAttribute('position').count
  for (const [key, a] of Object.entries(base.attributes)) {
    const b = extra.getAttribute(key)
    const array = new Float32Array((a.count + count) * a.itemSize)
    array.set(a.array)
    if (b) array.set(b.array, a.count * a.itemSize)
    result.setAttribute(key, new THREE.BufferAttribute(array, a.itemSize))
  }
  extra.dispose()
  return result
}

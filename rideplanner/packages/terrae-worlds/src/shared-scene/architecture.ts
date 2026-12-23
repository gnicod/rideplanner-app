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
export function detailedBuilding(name: keyof typeof details, base: THREE.BufferGeometry) {
  const extra = expandRideModel(name, details[name])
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

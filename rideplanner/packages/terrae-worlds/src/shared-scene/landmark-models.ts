import { expandRideModel } from './world-model'
import { landmarkSources } from './world-model-library'

export { landmarkSources }

export type Landmark = keyof typeof landmarkSources

export function isLandmark(k: string): k is Landmark {
  return Object.hasOwn(landmarkSources, k)
}

export function landmarkModel(k: Landmark) {
  return expandRideModel(k, landmarkSources[k])
}

// Each pair shares a pivot. Use the same instance matrices and material on
// approach and departure, changing only the geometry in the landscape cache.
export const LANDMARK_LOD: [Landmark, Landmark][] = []
for (const name of Object.keys(landmarkSources)) {
  const far = name + '-far'
  if (isLandmark(name) && isLandmark(far)) LANDMARK_LOD.push([name, far])
}

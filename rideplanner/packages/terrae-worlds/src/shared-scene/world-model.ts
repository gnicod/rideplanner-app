import { models as common, expandRideModel } from '@terrae/engine/scene-kit'
import { models as cliffs } from './world-model-library'

export { expandRideModel }
export const models = { ...common, ...cliffs }

export function isRideModel(name: string): name is keyof typeof models {
  return Object.hasOwn(models, name)
}

export function rideModel(name: keyof typeof models) {
  return expandRideModel(name, models[name])
}

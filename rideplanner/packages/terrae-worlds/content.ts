import { prepareModels as common } from '@terrae/engine/content'
import { prepareModels as regional } from './src/shared-scene/world-model-library'

/** Hold both libraries until a ride is disposed, including concurrent mounts. */
export async function prepareModels(world?: string, scenic = false) {
  const results = await Promise.allSettled([common(), regional(world, scenic)])
  const release = () => {
    for (const result of results) if (result.status === 'fulfilled') result.value()
  }
  const failure = results.find(result => result.status === 'rejected')
  if (failure) {
    release()
    throw failure.reason
  }
  return release
}

import grand from './grand-models.json'
import classics from './classic-models.json'
import cliffs from './ride-cliffs.json'
import landmarks from './ride-landmarks.json'
import latitudes from './latitude-models.json'
import horizons from './horizon-models.json'
import journeys from './journey-models.json'

export const models = { ...cliffs }
export const landmarkSources = { ...grand, ...landmarks, ...journeys, ...latitudes, ...horizons, ...classics }

// Development and standalone builds use the Blender exports directly.
// The optional Vite plugin substitutes the binary loader in release builds.
export const prepareModels: (world?: string, scenic?: boolean) => Promise<() => void> = async () => {
  return () => undefined
}

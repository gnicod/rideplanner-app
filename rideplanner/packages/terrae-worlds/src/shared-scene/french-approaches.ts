import { tourSites } from './tour-sites'

export const GALETTE_M = -620
export const PARVIS_M = 43
export const GATE_SCALE = 1.5

// Station relative to the monument, then road bearing in radians. Smooth
// transitions keep the rider in the lane even between 5 m profile samples.
// Rue Lepic bends west and back, past the mill and into narrow Rue Norvins.
// The last turn puts the rider below the south-facing basilica.
const montmartre = [
  // Eastbound Rue Lepic, the turn into Norvins and the southbound
  // leg around Place du Tertre. Bearings softened from the first pass.
  [-824, 0.41],
  [-738, 0.14],
  [-687, 0.13],
  [-602, 0.56],
  [-561, 0.33],
  [-515, -0.51],
  [-471, -0.29],
  [-427, 0.16],
  [-379, 0.49],
  [-338, 0.32],
  [-294, 1.24],
  [-249, 0.88],
  [-201, 0.16],
  [-158, -0.23],
  [-119, -1.41],
  [-41, -1.41],
  [-5, 0],
  [53, 0],
  [122, 0.8],
  [222, 0.8],
]
// Rue Foch, the vault, bridge, then around the Promenade du Peyrou.
// The equestrian statue and water tower stay on the original sightline.
const foch = [
  [-406, 0.4],
  [-326, 0.4],
  [-246, 0],
  [20, 0],
  [82, 1.02],
  [171, 1.02],
  [258, 0.06],
  [316, 0.06],
]

export function frenchApproach(landmark: string | undefined, length: number) {
  if (landmark !== 'gt-sacre-coeur' && landmark !== 'gt-peyrou') return
  const keys = landmark === 'gt-sacre-coeur' ? montmartre : foch
  const centre = length * tourSites[landmark].fraction
  return (station: number, normal: number) => {
    const s = station - centre
    const blend = (a: number, b: number, x: number) => a + (b - a) * x * x * (3 - 2 * x)
    const [first, start] = keys[0],
      [last, end] = keys[keys.length - 1]
    if (s < first - 105 || s > last + 105) return normal
    if (s <= first) return blend(start, normal, (first - s) / 105)
    if (s >= last) return blend(end, normal, (s - last) / 105)
    const j = keys.findIndex(([at]) => s <= at)
    const [a, u] = keys[j - 1],
      [b, v] = keys[j]
    return blend(u, v, (s - a) / (b - a))
  }
}

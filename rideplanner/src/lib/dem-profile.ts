// Which profile samples are map-terrain heights (lib/dem-elevation, a checked or opened file).
//
// Terrain tiles read the hillside, not the road: on hairpins and along cliffs the steepest
// 500 m comes out too steep (14.4% on the Alpe d'Huez against BRouter's 11.7%, after the
// along-road average). So no steepest-500 m figure is ever measured on these heights: a climb
// that rides a listed side shows that side's curated max (lib/climb-time climbMax500), any
// other stretch shows none ("—"). D+, averages and per-km gradients hold (dem-elevation.test).
//
// Marked per sample object, so a slice of the profile (a day, the final 10 km, a selection)
// is still recognised: slices keep the same point objects.

const demPoints = new WeakSet<object>()

/** Mark every sample of a profile as terrain heights */
export function markDemPoints(points: readonly object[]): void {
  for (const p of points) demPoints.add(p)
}

/** True when the profile's heights come from the terrain tiles (its middle sample is marked) */
export function isDemProfile(points: ArrayLike<object> | readonly object[]): boolean {
  const n = points.length
  if (n === 0) return false
  const mid = points[n >> 1]
  return typeof mid === 'object' && mid !== null && demPoints.has(mid)
}

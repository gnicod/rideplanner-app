import type { PlaceDef } from '../world-map'

// Dry washes cross the highway and Gum Creek. The bed and both banks
// share this distance field with the sand, cobbles and river red gums.
export function washDistance(x: number, z: number) {
  const east = z - 320 - 83 * Math.sin((x - 4850) / 190) - 25 * Math.sin((x - 4850) / 47)
  const west = x + 2450 - 92 * Math.sin((z - 2090) / 145) - 18 * Math.sin((z - 2090) / 44)
  return Math.min(Math.abs(east), Math.abs(west))
}

export function desertRelief(x: number, z: number) {
  const d = washDistance(x, z)
  // Carve the plain only. Road profiles and the centre of the ford
  // are locked to the original ride by compileWorld.
  if (d < 80) return -3.2 * Math.exp(-((d / 28) ** 2)) + 1.2 * Math.exp(-(((d - 48) / 15) ** 2))
  return 0
}

const rim = (x: number, z: number, scale: number, yaw: number, height: number) =>
  ({ kind: 'sandstone-rim', x, z, scale, yaw, height })
const dome = (x: number, z: number, scale: number, yaw: number, height: number) =>
  ({ kind: 'red-dome', x, z, scale, yaw, height })

export const RED_CENTRE_PLACES: PlaceDef[] = [
  // The opening straight frames a stepped face, then a smaller outlier.
  rim(-3440, 3075, 3.78, .35, 3.56), rim(-2740, 3040, 1.55, .08, 1.74),
  dome(-4470, 2650, .92, .46, .95), rim(-3820, 2280, .86, -.34, .68),
  // Beyond Yulara a single long loaf, seen from either approach.
  { kind: 'monolith', x: 2900, z: 1090, scale: 2.63, yaw: .04, height: 3.27 },
  rim(2030, -1040, 2.32, .66, 3.3), rim(1420, -470, 1.15, .95, 1.12),
  dome(320, -1220, 1.28, 1.12, 1.6), dome(270, -1450, .64, .5, .84),
  // Broken walls crowd the Kings Rim road before it opens to the west.
  rim(1740, -2630, 1.27, .23, .95), rim(1340, -2600, .77, .23, .68),
  rim(1000, -3000, 1.15, .22, .82), rim(640, -2920, .85, .27, .61),
  rim(3650, -3690, 2.76, -.4, 2.2), rim(4950, -2220, 2.25, .92, 1.9),
  // Rounded shoulders and gaps between domes on the return to Kata Tjuta.
  dome(-2550, 80, 2.13, -.42, 2.33), dome(-2200, 440, 1.42, .16, 1.18),
  dome(-4370, -2520, 1.64, .57, 2.41), dome(-4670, -2340, 1.17, .24, 1.82),
  dome(-5000, -2200, .98, -.13, 1.43), dome(-3980, -2440, .84, -.32, 1.45),
  rim(-5550, -870, 1.74, 1.35, 1.65), rim(-2300, -3690, 3.21, -.13, 2.37),
]

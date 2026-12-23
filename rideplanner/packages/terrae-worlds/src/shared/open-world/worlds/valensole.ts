// Authored metres on the fictional Route de la Lavande.
export const AQUEDUCT_M = 6000
export const MILL = { x: -3438.6, z: 1784.2, yaw: -1.02 }

export function plateauRelief(x: number, z: number) {
  // Raise the hamlet above the road and seat the ends of the arcade in
  // opposite banks. This relief is applied after grading the network.
  const mound = (u: number, v: number) => Math.exp(-u * u - v * v)
  return 17 * mound((x + 632) / 116, (z - 1752) / 73)
    + 7 * mound((x - MILL.x) / 82, (z - MILL.z) / 57)
    + 31 * mound((x - 781) / 91, (z - 1580) / 62)
    + 32 * mound((x - 934) / 102, (z - 1896) / 65)
}

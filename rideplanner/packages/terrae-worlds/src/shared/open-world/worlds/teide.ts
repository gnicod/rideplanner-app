import type { PlaceDef } from '../world-map'

// Only the miniature island compresses altitude. Mapped TF-21 rides use
// the true inversion height from atmosphere.ts.
export const ISLAND_CLOUD_M = 217
export const PEAK = { x: 2070, z: -1080 }
export const CALDERA: [number, number][] = [
  [-280, -2490], [-65, -2390], [120, -2270], [256, -2255],
  [505, -2100], [680, -2070], [830, -2160], [1080, -2460],
  [1340, -2575], [1650, -2590], [1890, -2670], [2230, -2600],
  [2530, -2480], [2880, -2520], [3190, -2370], [3480, -2470],
  [3720, -2390], [3980, -2360],
]

// Eroded side valleys, a broken outer rim and a sheltered black-sand bay.
// These terms dress the land after grading. They never enter trainer data.
export function teideRelief(x: number, z: number) {
  const peak = (a: number, b: number, rx: number, rz: number) =>
    Math.exp(-(((x - a) / rx) ** 2 + ((z - b) / rz) ** 2))
  const outer = 1 - Math.min(1, Math.abs(z + 3950 + 240 * Math.sin(x / 575)) / 930)
  // The headland shelters the lighthouse. Behind it, the basalt shore
  // slopes into the Atlantic close to the south side of Costa de Lava.
  const bay = Math.max(0, 1 - Math.abs(x - 1040) / 410)
  const beach = Math.min(1, Math.max(0, (z - 2056 + 0.00057 * (x - 1020) ** 2) / 68))
  const summit = Math.max(0, 1 - Math.hypot(x - PEAK.x, z - PEAK.z) / 920)
  return 365 * summit ** 1.3 - 52 * bay * beach + 156 * outer * outer * (1 + .26 * Math.cos(x / 154) + .18 * Math.sin(x / 64))
    - 145 * peak(476, -1680, 690, 490) - 173 * peak(3380, -1650, 458, 565)
    - 202 * peak(-1610, -2600, 680, 764) + 99 * peak(-2580, -1010, 780, 760)
}

export const TEIDE_PLACES: PlaceDef[] = [
  { kind: 'teide', ...PEAK },
  { kind: 'roque', x: 761, z: -2460, scale: 2.4, yaw: .65 },
  { kind: 'roque', x: 676, z: -2390, scale: 1.36, yaw: -.38 },
  { kind: 'roque', x: 620, z: -2400, scale: .88, yaw: .28 },
  { kind: 'roque', x: -1760, z: -2990, scale: 1.75, yaw: -.6 },
  { kind: 'roque', x: 3620, z: -923, scale: 1.87, yaw: 1.2 },
  { kind: 'izana', x: 2640, z: -2875 },
  { kind: 'izana', x: 2690, z: -2860, scale: .61 },
  { kind: 'izana', x: 2720, z: -2840, scale: .45 },
  { kind: 'lava-beacon', x: 1430, z: 2088 },
]

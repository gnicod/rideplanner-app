import type { RoadDef, WorldDef } from '../world-map'

// The two lanes leave the original lake circuit to the west. Stay on
// Vignoble after Salins for a shorter return via Combe des Prés.
const vignoble: RoadDef = {
  id: 'vignoble', name: 'Château-Chalon · Salins-les-Bains', half: 3, maxGrade: .085, extension: true,
  pts: [
    [-4730, 500], [-4930, 620], [-5190, 643], [-5450, 801], [-5620, 863],
    [-5860, 826], [-6040, 860], [-6260, 738], [-6350, 716], [-6590, 710], [-6810, 678],
    [-6960, 590], [-6960, 502], [-6880, 455], [-6730, 470], [-6570, 470],
    [-6490, 446], [-6440, 345], [-6490, 224], [-6615, 65], [-6520, -180],
    [-6550, -383], [-6770, -705], [-6790, -865], [-6790, -1030], [-6790, -1150],
    [-6827, -1320], [-6790, -1580],
    [-6800, -1780], [-6770, -1950], [-6780, -2170], [-6760, -2400], [-6610, -2590],
    [-6350, -2660], [-6170, -2800], [-5880, -2720], [-5650, -2770], [-5340, -2590],
    [-5030, -2700], [-4780, -2600], [-4580, -2630], [-4360, -2520],
  ],
}

const poupet: RoadDef = {
  id: 'poupet', name: 'Mont Poupet', half: 2.8, unmarked: true, maxGrade: .099, extension: true,
  pts: [
    [-6610, -2590], [-6710, -2760], [-6920, -2950], [-6940, -3110],
    [-6830, -3230], [-6530, -3370], [-6430, -3450], [-6460, -3520],
    [-6740, -3620], [-7050, -3810], [-7080, -3900], [-7000, -3950],
    [-6820, -4000], [-6530, -4170], [-6350, -4310], [-6370, -4390],
    [-6700, -4560], [-6830, -4680], [-6740, -4780], [-6360, -4900],
    [-6120, -5050], [-6070, -5150], [-6150, -5210], [-6460, -5290],
    [-6570, -5420], [-6520, -5530], [-6320, -5600], [-6100, -5650],
    [-5940, -5650], [-5790, -5730], [-5530, -5660], [-5390, -5440],
    [-5210, -5350], [-5040, -5100], [-4750, -4920], [-4490, -4860],
    [-4340, -4640], [-4370, -4300], [-4190, -4140], [-3890, -4120],
    [-3720, -3940], [-3740, -3590], [-3620, -3400], [-3550, -2980],
  ],
}

export const FORTS = [
  { kind: 'fort-belin', x: -6670, z: -1720, yaw: -.38 },
  { kind: 'fort-saint-andre', x: -6910, z: -1810, yaw: .38 },
]

// Keep clear views up to the ramparts and across the south-facing vines
// from both approaches, including the adjoining scenery tiles.
export function revermontSite(x: number, z: number) {
  if (x > -5450) return
  if (z > 130 && z < 955 && x > -7090) return 'chalon'
  if (z < -805 && z > -2230 && x > -7130 && x < -6480) return 'salins'
  if (z < -5350 && z > -5860 && x > -6520 && x < -5740) return 'poupet'
}

function ease(t: number) {
  t = Math.max(0, Math.min(1, t))
  return t * t * (3 - 2 * t)
}

function revermont(x: number, z: number, ground: number) {
  // Fade before the old carriageways so their compiled profiles never change.
  const approach = ease((-z - 1840) / 650) * ease((z + 3210) / 400)
  const west = ease((-x - 4930 + approach * 465) / (1350 + approach * 850))
  const north = ease((-z - 3920) / 1100) * ease((-x - 3100) / 1650)
  const blend = Math.max(west, north)
  if (!blend) return ground
  const folds = Math.sin(x / 134 + z / 243) * 3 + Math.cos(z / 109) * 2
  // A limestone spur with a gentle western approach and a broken south face.
  const lip = 550 + (x + 6500) * .17 + 8 * Math.cos(x / 29)
  const edge = ease((lip - z) / 48) * ease((-6350 - x) / 57)
  const spur = ease((z + 910) / 1300) * (ease((930 - z) / 630) * 52 +
    43 * (edge + (1 - edge) * ease((-x - 6230) / 1070)))
  const valley = 523 + spur + folds * (1 - edge) + 10 * Math.sin(z / 420) * ease((-z - 180) / 1400)
  // The climb traverses the same broad, forested face several times.
  const rise = Math.max(0, Math.min(1, (-z - 2570) / 3010))
  const ridge = 853 - 324 * (1 - rise) - 36 * ease((x + 5770) / 920)
  const summit = ease((-z - 5180) / 415)
  const crown = 13 * ease(Math.hypot(x + 6100, z + 5650) / 530)
  const y = valley + (ridge + folds * (1 - summit) - summit * crown - valley) * ease((-z - 2400) / 540)
  return ground + blend * (y - ground)
}

function revermontRelief(x: number, z: number) {
  if (z < -5000) return -58 * ease((z + 5630) / 250) * ease((-z - 5000) / 310) * ease(1 - Math.abs(x + 6000) / 435)
  if (z < -2300 || z > -1250 || x < -7400 || x > -6200) return 0
  let rise = 0
  for (const fort of FORTS) {
    const side = fort.kind === 'fort-belin' ? 1 : -1
    const dx = (x - fort.x)*side
    const dz = z - fort.z
    const d = Math.hypot(dx / (dx < 0 ? 87 : 232), (dz-.22*dx) / 144)
    const strata = Math.sin(z/16+x/11) * .056 + Math.sin(x/22-z/41) * .095
    rise += (side > 0 ? 45 : 56) * ease((1.4 - d + strata * ease(d - .34)) / .95)
  }
  return rise
}

export function withRevermont(base: WorldDef): WorldDef {
  return {
    ...base,
    bounds: { ...base.bounds, x0: -8300, z0: -6600 },
    terrain: (x, z) => revermont(x, z, base.terrain(x, z)),
    hillside: revermontRelief,
    roads: [...base.roads, vignoble, poupet],
    places: [...base.places, ...FORTS],
    stops: [...base.stops,
      { name: 'Château-Chalon', x: -6570, z: 470, stamp: 'vigneron' },
      { name: 'Salins-les-Bains', x: -6770, z: -1950, stamp: 'remparts' },
      { name: 'Mont Poupet', x: -6100, z: -5650, stamp: 'poupet', viewpoint: true },
    ],
    routes: [...base.routes,
      { id: 'revermont', name: 'Château-Chalon · Salins-les-Bains · Mont Poupet', district: true,
        legs: [{ road: 'vignoble', to: 'poupet' }, { road: 'poupet' }] },
      // Stop at the road sample beside the cross. The full Revermont
      // stage continues over the crest and back to Crêt des Pins.
      { id: 'poupet', name: 'Mont Poupet', district: true, format: 'itt', legs: [{ road: 'poupet', to: 5712 }] },
    ],
  }
}

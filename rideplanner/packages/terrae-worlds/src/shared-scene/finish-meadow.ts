import { MathUtils } from 'three'

// Local cross sections through the final bends. The signed rates are the
// two banks above the road, followed by the width of the open shoulder,
// the direction of the distant bowl and the pigments for pasture and cut.
type Bank = [number, number, number, number, string, string]
const arrivals: Record<string, Bank | undefined> = {
  'gt-sibillini': [-0.29, 0.41, 12, 1, '#81a64a', '#988675'],
  'gt-campo': [0.19, -0.07, 32, -1, '#648145', '#bab49b'],
  'gt-livata': [0.12, 0.22, 24, 1, '#547535', '#807a69'],
  'gt-due-santi': [0.34, -0.23, 15, -1, '#608443', '#938e82'],
  'gt-bobbio': [0.14, 0.39, 12, 1, '#79a142', '#a8a391'],
  'gt-campiglio': [-0.12, 0.29, 27, -1, '#52783b', '#a59789'],
  'gt-zoncolan': [0.56, 0.39, 7, 1, '#70a341', '#7b805c'],
  'gt-colombier': [-0.35, 0.42, 8, 1, '#79a740', '#a19c82'],
  'gt-saisies': [0.18, -0.24, 22, -1, '#6a9438', '#aba18a'],
  'gt-portet': [-0.46, 0.35, 9, 1, '#699c42', '#8e8a7a'],
}

// Keep the pavement, building foundations and fan barriers in the road
// frame. The more distant roll of the terrain stays fixed in the map.
export function finishMeadow(key: string, finish: number, x: number, z: number) {
  const section = arrivals[key]
  if (!section) return
  const [left, right, edge, side, grass, rock] = section
  const { smoothstep } = MathUtils
  function ground(s: number, d: number, p: { x: number; y: number; z: number }, base: number) {
    const w = Math.abs(d), u = s - finish
    if (w < edge) return base
    // The cross stands on an exposed shoulder. Let the ridge fall away
    // behind it instead of bringing the far bowl up against the cross.
    if (key === 'gt-colombier' && d > 0) {
      if (w > 1650 || u < -630 || u > 660) return base
      const k = smoothstep(w, edge, 43) * (1 - smoothstep(w, 720, 1650)) *
        (1 - smoothstep(Math.abs(u), 225, 630))
      const spur = 4 * Math.sin((p.x - x) / 85 + (p.z - z) / 65)
      const shoulder = Math.min(7, (d - edge) * 0.13) - 0.19 * Math.max(0, d - 83)
      return base + (p.y + shoulder + spur - base) * k
    }
    if (w >= 600 || u < -440 || u > 355) return base
    const a = p.x - x, b = p.z - z
    const shoulder = smoothstep(w, edge, edge + 28)
    const inner = smoothstep(u, -440, -202) * (1 - smoothstep(u, 145, 355))
    const fold = Math.sin(a / 51 + b / 47) + 0.42 * Math.cos(a / 18 - b / 24)
    const roll = Math.min(115, w - edge) * ((d > 0 ? right : left) + 0.065 * fold)
    const skirt = smoothstep(w, 108, 465) * (95 + 41 * Math.cos(a / 100 + side * b / 76))
    const target = p.y - 0.15 + roll + skirt
    return base + (target - base) * shoulder * inner * (1 - smoothstep(w, 260, 600))
  }
  function colour(s: number, d: number, px: number, pz: number) {
    const w = Math.abs(d)
    if (s < finish - 370 || s > finish + 250 || w < edge || w > 400) return
    const patch = Math.sin((px - x) / 37 + (pz - z) / 32) + 0.5 * Math.sin((px - x) / 14 - (pz - z) / 45)
    return w > 40 && patch > 1.06 ? rock : grass
  }
  return { ground, colour }
}

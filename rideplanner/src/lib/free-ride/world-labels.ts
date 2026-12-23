interface Stop { name: string; x: number; z: number }
interface Bounds { x0: number; x1: number; z0: number; z1: number }

export function worldLabelSize(world: { id: string; bounds: Bounds }) {
  if (world.id === 'catalunya') return 385
  return Math.max(330, Math.round((world.bounds.z1 - world.bounds.z0) / 40))
}

// Keep navigation coordinates on the road. Move the text, never the stop.
// Reserve room around every pin before placing any labels, including on
// tiny preview maps where the SVG cannot measure text while hidden.
export function worldLabels<T extends Stop>(stops: T[], bounds: Bounds, font: number) {
  const boxes = stops.map(p => ({ x: p.x, z: p.z, w: 175, h: 175 }))
  return stops.map(p => {
    const w = Math.min((bounds.x1 - bounds.x0) / 2 - 60, (p.name.length * .32 + .3) * font)
    const h = font * .66
    const radius = stops.some(q => q !== p && Math.hypot(p.x - q.x, p.z - q.z) < 310) ? 62 : 126
    let best = Infinity
    let labelX = p.x, labelZ = p.z
    for (const lift of [-1, 1, -2, 2, -3, 3, -4, 4]) {
      for (const side of [0, -1, 1]) {
        const x = Math.max(bounds.x0 + w + 35, Math.min(bounds.x1 - w - 35, p.x + side * (w + 95)))
        const z = p.z + lift * font * 1.48
        if (z - h < bounds.z0 || z + h > bounds.z1) continue
        const hits = boxes.filter(b => Math.abs(x - b.x) < w + b.w && Math.abs(z - b.z) < h + b.h).length
        const score = hits * 100000 + Math.hypot(x - p.x, z - p.z)
        if (score >= best) continue
        best = score
        labelX = x
        labelZ = z
      }
    }
    boxes.push({ x: labelX, z: labelZ, w, h })
    return { ...p, labelX, labelZ, radius, width: w * 2 }
  })
}

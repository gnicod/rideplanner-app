// Neighbours bunch around the view at the front. Wider pockets at the
// ends of each group leave room for a flag. Keep the same station for
// race audio and use the same lateral shift across adjacent rows.
export function supporterGroup(s: number, side: number, seed: number) {
  const phase = 0.79 * s + side * 2.7 + seed
  const spread = 0.5 + 0.5 * Math.sin(s * 0.237 - side * 1.94 + seed)
  const angle = phase + 1.2 * spread
  const gap = 0.5 + 0.5 * Math.cos(angle)
  return {
    setback: (0.25 + 0.7 * spread) * gap * gap,
    turn: 0.23 * Math.sin(angle),
    breadth: 1 + 0.086 * Math.sin(7.43 * phase + 0.85 * Math.cos(s * 2.7)),
  }
}

export class RoadsideSpace {
  private readonly spots = new Map<number, { s: number; d: number }[]>()
  begin() {
    this.spots.clear()
  }
  occupy(s: number, d: number) {
    const key = Math.floor(s)
    let list = this.spots.get(key)
    if (!list) this.spots.set(key, (list = []))
    list.push({ s, d })
  }
  // Squared separation, saturated at one metre. Adjacent buckets
  // suffice even at negative stations in the start area.
  separation(s: number, d: number) {
    let best = 1
    const key = Math.floor(s)
    for (let i = key - 1; i <= key + 1; i++) {
      const row = this.spots.get(i)
      if (!row) continue
      for (const p of row) {
        const along = p.s - s,
          across = p.d - d
        best = Math.min(best, along * along + across * across)
      }
    }
    return best
  }
  // Prefer the proposed group. If a neighbour already occupies that
  // patch, check the original position and small offsets on the verge.
  lane(s: number, d: number, setback: number, min: number, accept: (offset: number) => boolean) {
    const dir = Math.sign(d)
    const goal = Math.min(Math.abs(d) + setback, 6)
    let lane = d,
      best = this.separation(s, d)
    for (let i = 0; i < 7; i++) {
      if (i === 1 && best >= 0.31) break
      const next = dir * (goal + (i % 2 ? 1 : -1) * Math.ceil(i * 0.5) * 0.37)
      if (next * dir < min || next * dir > 6) continue
      const room = this.separation(s, next)
      if ((room <= best && room < 0.31) || !accept(next)) continue
      if (room >= 0.31) return next
      lane = next
      best = room
    }
    return lane
  }
}

// Work in track metres, before building the staff or the fabric.
// One list per road section, never searched by the animation loop.
export function flagPosition(
  s: number,
  side: number,
  spacing: number,
  lo: number,
  hi: number,
  people: RoadsideSpace,
  clear: (s: number, d: number) => boolean,
) {
  const phase = Math.sin(s * 1.347 + side * 0.97)
  const span = spacing * 0.38
  const target = s + span * phase
  let best = { s, d: side * 4.29 }
  let score = -1
  for (let i = 0; i < 24; i++) {
    // Spiral out from the preferred location. Keep every flag in
    // its original section, with a separation even on short climbs.
    const delta = i ? Math.ceil(i / 2) * (i % 2 ? 0.36 : -0.36) : 0
    const station = target + delta
    if (station < lo || station >= hi || Math.abs(station - s) > span) continue
    const d = side * (4.59 + 0.67 * Math.sin(s * 0.91 + i * 2.4))
    if (!clear(station, d)) continue
    const clearance = people.separation(station, d)
    if (clearance > score) {
      score = clearance
      best = { s: station, d }
      if (score > 0.51) break
    }
  }
  return score >= 0.25 || people.separation(s, side * 4.29) < score ? best : { s, d: side * 4.29 }
}

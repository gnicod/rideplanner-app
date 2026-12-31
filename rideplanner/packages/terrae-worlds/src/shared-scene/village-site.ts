type Ground = (s: number, d: number) => { x: number; y: number; z: number }

/** Find a dry shelf for a whole hamlet, preserving the side of the valley.
 * Measure actual horizontal distances on the ground mesh. The road can
 * turn sharply enough that station distance alone hides an escarpment.
 * Called when building the scenery, independent of the scenery RNG. */
export function villageSite(s: number, d: number, total: number, water: number, ground: Ground) {
  function grade(station: number, offset: number) {
    if (station < 60 || station > total - 60) return Infinity
    const centre = ground(station, offset)
    if (centre.y < water) return Infinity
    let worst = 0
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        if (!i && !j) continue
        const p = ground(station + i * 36, offset + j * 30)
        if (p.y < water) return Infinity
        const run = Math.hypot(p.x - centre.x, p.z - centre.z)
        worst = Math.max(worst, Math.abs(p.y - centre.y) / Math.max(run, 1))
      }
    }
    return worst
  }
  let best = grade(s, d)
  let site = { s, d }
  if (best <= 0.26) return site
  for (const along of [0, -55, 55, -110, 110, -165, 165]) {
    for (const across of [0, -60, 60, -120, 120, -180, 180, -240, 240, -320, 320]) {
      if ((!along && !across) || Math.abs(d) + across < 65) continue
      const offset = d + Math.sign(d) * across
      const score = grade(s + along, offset) + Math.hypot(along, across) * 0.00055
      if (score < best) {
        site = { s: s + along, d: offset }
        best = score
      }
    }
  }
  return site
}

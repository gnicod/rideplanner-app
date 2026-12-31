import finishes from './finish-bearings.json'
import summits from './summit-bearings.json'

type Heading = (s: number, normal: number) => number
type Crossing = { station: number; name: string }

function ease(t: number) {
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)
}

// The samples are metres along the road, independent of trainer power.
// Linear interpolation preserves the turn rate of the sampled chord.
function radians(line: number[], m: number) {
  const u = Math.max(0, Math.min(m / 10, line.length - 1))
  const i = Math.min(line.length - 2, Math.floor(u))
  return (line[i] + (line[i + 1] - line[i]) * (u - i)) * Math.PI / 180
}

export function raceBends(site: string, length: number, stops: Crossing[], regional: Heading): Heading {
  const finish = finishes[site as keyof typeof finishes]
  const cols = stops.filter(stop => Object.hasOwn(summits, stop.name)).map((stop, i, all) => {
    const gap = Math.min(stop.station - (all[i-1]?.station ?? 0), (all[i+1]?.station ?? length) - stop.station)
    return { at: stop.station, line: summits[stop.name as keyof typeof summits], reach: Math.min(179, gap * 0.49) }
  })
  if (!finish && !cols.length) return regional
  return (s, normal) => {
    const remaining = length - s
    if (finish && remaining < 281) {
      const t = ease((281 - remaining) / 101)
      const measured = radians(finish, 180 - remaining)
      if (t === 1) return measured
      return (1 - t) * regional(s, normal) + t * measured
    }
    for (const { at, reach, line } of cols) {
      const u = s - at
      if (Math.abs(u) >= reach) continue
      const t = ease((reach - Math.abs(u)) / (reach * 0.46))
      const measured = radians(line, 100 + u)
      if (t === 1) return measured
      return (1 - t) * regional(s, normal) + t * measured
    }
    return regional(s, normal)
  }
}

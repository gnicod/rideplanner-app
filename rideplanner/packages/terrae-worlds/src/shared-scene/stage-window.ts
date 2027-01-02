// A stage is built in 320 m sectors. Between half-sector crossings, keep
// the union of everything that could enter view anywhere in that span.
// The caller still evaluates the exact distance and fades on every draw.
// A jump in either direction can skip any number of sectors.
export function stageWindow<T extends { mid: number }>(
  rows: readonly T[], reach: (row: T) => number, hide: (row: T) => void,
) {
  const active: T[] = []
  let centre = Infinity
  let revision = 0
  return (s: number, generation = 0) => {
    if (Math.abs(s - centre) < 160 && revision === generation) return active
    active.length = 0
    centre = s
    revision = generation
    for (const row of rows) {
      if (Math.abs(row.mid - s) <= reach(row) + 160) active.push(row)
      else hide(row)
    }
    return active
  }
}

type Source = { p: number[], f: number[], c: string[] }
type Point = [number, number, number]

// Add the headwater and the buried foundation to the two Blender exports.
// Both still use their original material, animation and instanced draw.
export function cascadeChannel(source: Source, water: boolean): Source {
  const p = source.p.slice(), f = source.f.slice(), c = source.c.slice()
  function quad(a: Point, b: Point, d: Point, e: Point, ink: string) {
    const n = p.length / 3
    const dye = c.push(ink) - 1
    p.push(...a, ...b, ...d, ...e)
    f.push(n, n + 1, n + 2, dye, n, n + 2, n + 3, dye)
  }
  // The headwaters emerge between two ridges and widen at the first lip.
  // The last section overlaps the existing falling strands at z = 3.
  const course = [
    [-23, 44.6, -4.8, 1.7], [-18, 43.8, -4, 2.4], [-13, 42, .2, 2.8],
    [-9, 41.7, 1.5, 3.2], [-5, 40.3, .2, 3.65], [0, 40.1, -.4, 4.1], [4, 39.68, 0, 5.2],
  ]
  function bank(i: number, side: number, span: number, lift: number): Point {
    const [z, y, x, width] = course[i]
    return [x + side * (width + span), y + lift, z]
  }
  for (let i = 1; i < course.length; i++) {
    const j = i - 1
    if (water) {
      quad(bank(j, -1, 0, 0), bank(i, -1, 0, 0), bank(i, 1, 0, 0), bank(j, 1, 0, 0),
        i === 3 || i === 6 ? 'b8e3df' : '5ba7ad')
      continue
    }
    quad(bank(j, -1, 0, -.4), bank(i, -1, 0, -.4), bank(i, 1, 0, -.4), bank(j, 1, 0, -.4), '53584d')
    for (const side of [-1, 1]) {
      const [a, b] = side > 0 ? [j, i] : [i, j]
      const ridge = (k: number) => bank(k, side, 2.8, 1.6 + Math.sin(k * 1.83 + side) + (6 - k) * .28)
      quad(bank(a, side, -.35, -.42), bank(b, side, -.35, -.42), ridge(b), ridge(a), i % 2 ? '6d7460' : '455956')
      quad(ridge(a), ridge(b), bank(b, side, 12, -3.2), bank(a, side, 12, -3.2), i % 2 ? '53644c' : '687350')
      const foot = (k: number) => bank(k, side, 15, -65)
      quad(bank(a, side, 12, -3.2), bank(b, side, 12, -3.2), foot(b), foot(a), i % 2 ? '63685a' : '756b60')
    }
    // Close the head of the ravine down to the valley floor.
    if (j === 0) {
      quad(bank(j, 1, 12, -3.2), bank(j, 1, 15, -65), bank(j, -1, 15, -65), bank(j, -1, 12, -3.2), '646158')
      quad(bank(j, -1, 12, -3.2), bank(j, -1, 5, 4), bank(j, 1, 5, 4), bank(j, 1, 12, -3.2), '626951')
      quad(bank(j, -1, 5, 4), bank(i, -1, 3, -.65), bank(i, 1, 3, -.65), bank(j, 1, 5, 4), '565b53')
    }
  }
  if (!water) {
    // Rock below the plunge pool and its scree apron, including the downhill
    // side where a flat disk would otherwise be visible above a steep bank.
    function rim(i: number, y: number, r: number): Point {
      const a = i * Math.PI / 10
      const w = r * (1 + .042 * Math.sin(7 * a))
      return [23 * Math.cos(a) * w, y, 24 + 16 * Math.sin(a) * w]
    }
    for (let i = 0; i < 20; i++) {
      const j = i + 1
      quad(rim(i, .46, .94), rim(j, .46, .94), rim(j, -1.6, 1), rim(i, -1.6, 1), i % 3 ? '716e60' : '747e65')
      quad(rim(i, -1.6, 1), rim(j, -1.6, 1), rim(j, -19, 1.06), rim(i, -19, 1.06), i % 2 ? '525d55' : '696458')
      const n = p.length / 3
      p.push(0, .46, 24, ...rim(j, .46, .94), ...rim(i, .46, .94))
      f.push(n, n + 1, n + 2, c.push('6a7665') - 1)
    }
  }
  return { p, f, c }
}

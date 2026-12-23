// @ts-check
// Pixel-diff maths for the review tool. Pure functions on RGBA arrays; `pixelDiff` is also
// injected into the contact-sheet page (by its source text), so it must stay self-contained:
// no imports, no closures over module scope.

/**
 * Share of pixels that changed between two same-size RGBA images. A pixel changed when its
 * largest channel difference passes `threshold` (0-255; 24 skips dithering, water ripples and
 * antialiasing shimmer). With `mask` (RGBA, same size) it paints a heat view: changed pixels
 * magenta, the rest a faded grey of the "after" image.
 * @param {ArrayLike<number>} a
 * @param {ArrayLike<number>} b
 * @param {number} threshold
 * @param {Uint8ClampedArray | null} [mask]
 * @returns {{ changed: number, total: number, pct: number, meanDelta: number, maxDelta: number }}
 */
export function pixelDiff(a, b, threshold, mask) {
  if (a.length !== b.length) throw new Error('pixelDiff: images differ in size')
  const total = a.length / 4
  let changed = 0
  let sum = 0
  let maxDelta = 0
  for (let p = 0; p < a.length; p += 4) {
    const d = Math.max(Math.abs(a[p] - b[p]), Math.abs(a[p + 1] - b[p + 1]), Math.abs(a[p + 2] - b[p + 2]))
    sum += d
    if (d > maxDelta) maxDelta = d
    const hit = d > threshold
    if (hit) changed++
    if (mask) {
      if (hit) {
        mask[p] = 230
        mask[p + 1] = 20
        mask[p + 2] = 120
      } else {
        const g = 150 + ((b[p] + b[p + 1] + b[p + 2]) / 3) * 0.4
        mask[p] = g
        mask[p + 1] = g
        mask[p + 2] = g
      }
      mask[p + 3] = 255
    }
  }
  return { changed, total, pct: total ? (changed / total) * 100 : 0, meanDelta: total ? sum / total : 0, maxDelta }
}

/**
 * Diff entries ranked biggest change first (a missing side counts as 100 %)
 * @template {{ pct: number | null, name: string }} T
 * @param {T[]} entries
 * @returns {T[]}
 */
export function rankDiffs(entries) {
  return [...entries].sort((x, y) => (y.pct ?? 100) - (x.pct ?? 100) || x.name.localeCompare(y.name))
}

/**
 * summary.txt: one line per viewpoint, biggest change first, flagged over `flagPct`
 * @param {Array<{ name: string, pct: number | null, note?: string }>} entries
 * @param {{ baseline: string, flagPct?: number }} opts
 */
export function formatSummary(entries, { baseline, flagPct = 2 }) {
  const ranked = rankDiffs(entries)
  const flagged = ranked.filter((e) => e.pct === null || e.pct >= flagPct).length
  const lines = [`baseline: ${baseline}`, `${ranked.length} viewpoints, ${flagged} changed by ${flagPct}% or more`, '']
  for (const e of ranked) {
    const pct = e.pct === null ? '   n/a' : `${e.pct.toFixed(2).padStart(6)}%`
    lines.push(`${e.pct === null || e.pct >= flagPct ? '!' : ' '} ${pct}  ${e.name}${e.note ? `  (${e.note})` : ''}`)
  }
  return lines.join('\n') + '\n'
}

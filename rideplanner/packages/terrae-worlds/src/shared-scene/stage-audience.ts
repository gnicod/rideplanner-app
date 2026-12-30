// Occupied four-metre strips on each verge. Use route distance rather than
// Euclidean distance so the crowd on the next hairpin can't jump the queue.
export interface StageAudience {
  distance: number
  distant: number
  nearby: number
  pan: number
}

export function stageAudience(length: number) {
  const size = 4
  const bins = Math.ceil(length / size) + 1
  const left = new Uint16Array(bins)
  const right = new Uint16Array(bins)
  return {
    add(s: number, side: number) {
      if (s >= 0 && s <= length) (side < 0 ? left : right)[Math.floor(s / size)]++
    },
    at(s: number): StageAudience {
      let distant = 0,
        l = 0,
        r = 0
      const first = Math.max(0, Math.floor((s - 32) / size))
      const last = Math.min(bins - 1, Math.floor((s + 56) / size))
      for (let i = first; i <= last; i++) {
        const d = (i + 0.5) * size - s
        const reach = d < 0 ? 32 : 56
        const w = Math.max(0, 1 - Math.abs(d) / reach)
        distant += (left[i] + right[i]) * w * w
        const near = Math.max(0, 1 - Math.abs(d) / (d < 0 ? 6 : 10))
        l += left[i] * near * near
        r += right[i] * near * near
      }
      return {
        distance: s,
        distant: Math.min(1, Math.sqrt(distant / 152)),
        nearby: Math.min(1, (l + r) / 27),
        pan: (0.78 * (r - l)) / Math.max(3, l + r),
      }
    },
  }
}

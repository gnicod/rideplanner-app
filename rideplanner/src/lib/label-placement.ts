// Greedy label placement for the printed roadbook map: climb tops, notes and km marks
// sit close together on a hilly route, and their labels used to print on top of each
// other. Each label tries a few spots around its point, nearest first, and takes the
// first one that hits nothing already placed. A label pushed away from its point gets a
// leader line; an optional label (km numbers) that finds no room is dropped instead.

export type XY = [number, number]

export interface Box { x: number; y: number; w: number; h: number }

export interface LabelRequest {
  id: string
  /** The point the label names, in frame px */
  anchor: XY
  w: number
  h: number
  /** Distance from the point to the label's near edge in the default spot */
  gap: number
  /** Where the label sits when there is room: centred on the point (note tags) or beside it */
  prefer: 'center' | 'right' | 'above-right'
  /** Optional labels are dropped when nothing fits; required ones take the least-bad spot */
  optional?: boolean
}

export interface PlacedLabel extends Box {
  id: string
  anchor: XY
  /** Moved off its default spot: draw a leader line from the point */
  leader: boolean
}

const PAD = 1.5

function overlapArea(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + PAD * 2
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + PAD * 2
  return w > 0 && h > 0 ? w * h : 0
}

/** Candidate boxes for a label, the preferred spot first, then rings further out */
function candidates(r: LabelRequest): Array<{ box: Box; leader: boolean }> {
  const [ax, ay] = r.anchor
  const { w, h, gap } = r
  const out: Array<{ box: Box; leader: boolean }> = []
  if (r.prefer === 'center') out.push({ box: { x: ax - w / 2, y: ay - h / 2, w, h }, leader: false })
  if (r.prefer === 'above-right') out.push({ box: { x: ax + gap, y: ay - gap - h, w, h }, leader: false })
  // Right, left, above, below, then the diagonals, at 1x, 2x and 3.2x the gap
  const rings = r.prefer === 'center' ? [1.4, 2.4, 3.6] : [1, 2, 3.2]
  rings.forEach((k, ring) => {
    const d = (r.prefer === 'center' ? Math.max(gap, 6) : gap) * k
    const leader = ring > 0 || r.prefer === 'center'
    const spots: Box[] = [
      { x: ax + d, y: ay - h / 2, w, h },
      { x: ax - d - w, y: ay - h / 2, w, h },
      { x: ax - w / 2, y: ay - d - h, w, h },
      { x: ax - w / 2, y: ay + d, w, h },
      { x: ax + d, y: ay - d - h, w, h },
      { x: ax - d - w, y: ay - d - h, w, h },
      { x: ax + d, y: ay + d, w, h },
      { x: ax - d - w, y: ay + d, w, h },
    ]
    for (const box of spots) out.push({ box, leader })
  })
  return out
}

/**
 * Place labels in the order given (put the important ones first). `obstacles` are the
 * glyphs already drawn (start and finish markers, climb triangles, km dots). A label never
 * counts its own point's glyph as an obstacle
 */
export function placeLabels(
  requests: LabelRequest[],
  obstacles: Array<Box & { owner?: string }>,
  frame: { w: number; h: number },
): PlacedLabel[] {
  const placed: PlacedLabel[] = []
  for (const r of requests) {
    const blockers = [...obstacles.filter((o) => o.owner !== r.id), ...placed]
    let best: { box: Box; leader: boolean; cost: number } | null = null
    for (const c of candidates(r)) {
      const { box } = c
      const outside = box.x < 1 || box.y < 1 || box.x + box.w > frame.w - 1 || box.y + box.h > frame.h - 1
      if (outside) continue
      const cost = blockers.reduce((sum, b) => sum + overlapArea(box, b), 0)
      if (cost === 0) { best = { ...c, cost }; break }
      if (!best || cost < best.cost) best = { ...c, cost }
    }
    if (!best || (best.cost > 0 && r.optional)) continue
    placed.push({ id: r.id, anchor: r.anchor, ...best.box, leader: best.leader })
  }
  return placed
}

/** The point of a box nearest to `p`: where a leader line meets its label */
export function nearestOnBox(box: Box, p: XY): XY {
  return [
    Math.min(Math.max(p[0], box.x), box.x + box.w),
    Math.min(Math.max(p[1], box.y), box.y + box.h),
  ]
}

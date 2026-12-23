// Where a map pill sits so it doesn't cover the route line: above, below, beside or at a
// corner of its point, and at the middle of its stretch or a third of the way in from an end,
// whichever box crosses the least of the line on screen. Pure: the caller projects the route
// to screen px (MapLibre) and measures the pill

export type LabelSide = 'top' | 'bottom' | 'right' | 'left' | 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left'
type XY = [number, number]
export interface Box { x: number; y: number; w: number; h: number }

/** Tried in this order: a tie (often none crossed) keeps the pill above, where it always was */
export const LABEL_SIDES: LabelSide[] = ['top', 'bottom', 'right', 'left', 'top-right', 'top-left', 'bottom-right', 'bottom-left']

/** Half the drawn line (the 15 px dashed casing): a box this close to the line touches it */
const LINE_HALF_PX = 8
/** Sampling step along each segment, px */
const STEP_PX = 3
/** A box that leaves the visible map: worse than covering a stretch of the line */
const OFF_FRAME_COST = 1000
/** Each other pin or label the box would sit on (a descent label, a col pin): a tap target lost */
const OBSTACLE_COST = 500

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

export function sideBox(side: LabelSide, anchor: XY, w: number, h: number, gap: number): Box {
  const [ax, ay] = anchor
  // Corners sit closer: the gap is measured on both axes
  const d = Math.round(gap * 0.7)
  switch (side) {
    case 'top': return { x: ax - w / 2, y: ay - gap - h, w, h }
    case 'bottom': return { x: ax - w / 2, y: ay + gap, w, h }
    case 'right': return { x: ax + gap, y: ay - h / 2, w, h }
    case 'left': return { x: ax - gap - w, y: ay - h / 2, w, h }
    case 'top-right': return { x: ax + d, y: ay - d - h, w, h }
    case 'top-left': return { x: ax - d - w, y: ay - d - h, w, h }
    case 'bottom-right': return { x: ax + d, y: ay + d, w, h }
    case 'bottom-left': return { x: ax - d - w, y: ay + d, w, h }
  }
}

/** How much of the line (px, sampled) runs under the box, the line's width included */
export function lineUnderBox(line: readonly XY[], box: Box): number {
  const x0 = box.x - LINE_HALF_PX, x1 = box.x + box.w + LINE_HALF_PX
  const y0 = box.y - LINE_HALF_PX, y1 = box.y + box.h + LINE_HALF_PX
  let hits = 0
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, ay] = line[i]
    const [bx, by] = line[i + 1]
    // Segment fully on one side of the box: skip
    if ((ax < x0 && bx < x0) || (ax > x1 && bx > x1) || (ay < y0 && by < y0) || (ay > y1 && by > y1)) continue
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / STEP_PX))
    for (let k = 0; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n
      const y = ay + ((by - ay) * k) / n
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1) hits++
    }
  }
  return hits
}

/**
 * The anchor (index into `anchors`, the preferred one first) and side whose box covers the
 * least of the line, over every pass of it. A box that leaves the visible map counts as
 * covering a lot (the pill would be cut off), so an edge pushes the pill inwards; one on
 * another pin or label (`obstacles`, screen boxes) as well, so it never hides a tap target
 */
export function pickLabelPlacement(
  lines: readonly (readonly XY[])[],
  anchors: readonly XY[],
  size: { w: number; h: number },
  gap: number,
  frame?: { w: number; h: number },
  obstacles: readonly Box[] = [],
): { anchor: number; side: LabelSide } {
  let best = { anchor: 0, side: LABEL_SIDES[0] }
  let bestCost = Infinity
  anchors.forEach((anchor, a) => {
    for (const side of LABEL_SIDES) {
      const box = sideBox(side, anchor, size.w, size.h, gap)
      let cost = lines.reduce((sum, line) => sum + lineUnderBox(line, box), 0)
      if (frame && (box.x < 0 || box.y < 0 || box.x + box.w > frame.w || box.y + box.h > frame.h)) cost += OFF_FRAME_COST
      for (const o of obstacles) if (overlaps(box, o)) cost += OBSTACLE_COST
      if (cost < bestCost) {
        best = { anchor: a, side }
        bestCost = cost
      }
      if (bestCost === 0) return
    }
  })
  return best
}

/** The side around one point: pickLabelPlacement with a single anchor */
export function pickLabelSide(
  lines: readonly (readonly XY[])[],
  anchor: XY,
  size: { w: number; h: number },
  gap: number,
  frame?: { w: number; h: number },
): LabelSide {
  return pickLabelPlacement(lines, [anchor], size, gap, frame).side
}

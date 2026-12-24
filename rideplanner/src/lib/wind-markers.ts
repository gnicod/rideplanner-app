/** Prioritize the selected reading where 44px touch targets overlap on hairpins. */
export function visibleWindPoints(pixels: { x: number; y: number }[], selected: number): number[] {
  if (!pixels[selected]) return []
  const visible = [selected]
  pixels.forEach(({ x, y }, i) => {
    if (visible.every(j => Math.hypot(x - pixels[j].x, y - pixels[j].y) >= 44)) visible.push(i)
  })
  return visible
}

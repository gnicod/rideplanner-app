type Focus = { x: number; y: number; z: number; fx: number; fz: number }

/** Wide helicopter shot looking back along the course, circling the finish.
 * Keep the line low in frame so the skyline stays above the results panel. */
export function finishCamera(focus: Focus, seconds: number, groundY: (x: number, z: number) => number) {
  const angle = Math.atan2(focus.fz, focus.fx) + seconds * Math.PI / 42
  const dx = Math.cos(angle)
  const dz = Math.sin(angle)
  const x = focus.x + dx * 76
  const z = focus.z + dz * 76
  const ground = groundY(x, z)
  const y = Math.max(focus.y + 43, Number.isFinite(ground) ? ground + 24 : -Infinity)
  return {
    pos: { x, y, z },
    look: { x: focus.x, y: focus.y + 21, z: focus.z },
  }
}

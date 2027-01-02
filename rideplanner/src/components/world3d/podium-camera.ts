interface PodiumFocus {
  x: number
  y: number
  z: number
  fx: number
  fz: number
  player?: number
}

// Start with the village and the whole stand, then ease towards the
// rider's step. Express framing at the plane of the three faces so a
// different riding lens or screen shape cannot cut off a runner-up.
export function podiumShot(f: PodiumFocus, seconds: number, aspect: number, fov: number, still: boolean) {
  const phase = still ? 1 : Math.min(1, Math.max(0, seconds / 5))
  const push = phase * phase * (3 - 2 * phase)
  const flank = f.player === 2 ? 1 : f.player === 3 ? -1 : 0
  const side = .55 * flank * push * Math.min(1, aspect)
  const arc = still ? 0 : .18 * Math.sin(.33 * seconds)
  const horizontal = Math.max(.25, aspect)
  const halfHeight = Math.max(5.15 - 2.67 * push, (3.9 - 1.48 * push + Math.abs(side)) / horizontal)
  const distance = Math.max(3.9, halfHeight / Math.tan(fov * Math.PI / 360))
  const ax = Math.cos(arc), az = Math.sin(arc)
  const look = {
    x: f.x - f.fz * side,
    y: f.y - .22 + .36 * push,
    z: f.z + f.fx * side,
  }
  const pos = {
    x: look.x + (f.fx * ax - f.fz * az) * distance,
    y: f.y + 1.65 - .9 * push,
    z: look.z + (f.fz * ax + f.fx * az) * distance,
  }
  return { pos, look }
}

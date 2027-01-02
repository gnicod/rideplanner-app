import type { Place } from './tour-roadside'

// Axis along the road and positive local span across it. The hoist
// follows the same tilted centreline as the planted pole, even on bends.
export function flagStaff(x: number, ground: number, z: number, yaw: number, height: number, lean: number) {
  const tx = Math.cos(yaw),
    tz = -Math.sin(yaw)
  const drift = -Math.sin(lean),
    rise = Math.cos(lean)
  function at(h: number) {
    return { x: x + tx * drift * h, y: ground + rise * h, z: z + tz * drift * h }
  }
  return { tx, tz, at, height, lean, yaw }
}

export type Staff = ReturnType<typeof flagStaff>

// Plant both types of flag with the same fittings. The top of the
// fabric sits a little below the tip of the shaft.
const inset = 0.085
export function plantFlag(place: Place, staff: Staff, size: number, village = false) {
  const { at, height, yaw, lean } = staff
  const root = -0.23
  const width = village ? 0.065 : 0.056
  const mid = at((height + root) / 2)
  place('box', mid.x, mid.y, mid.z, width, height - root, width, village ? '#493f39' : '#494457', yaw, lean)
  for (const t of [0.035, size - 0.035]) {
    const tie = at(height - inset - t)
    place('box', tie.x, tie.y, tie.z, width + 0.02, 0.056, width + 0.02, '#dec699', yaw, lean)
  }
}

// The lower corner can drop 1.434 lengths in a trough, plus another
// .533 at full slack. Leave 2.2 m above each planted base for fans.
const clearance = 2.2
const trough = 1.435
export function flagHeight(height: number, size: number, lean: number) {
  return Math.max(height, (clearance + trough * size) / Math.cos(lean) + inset)
}

// Compute resting folds just once. The lower corner of a loose flag
// falls back towards the pole. Keep low poles clear of spectators.
export function flyingCloth(staff: Staff, station: number, dir: number, size: number, taper = false) {
  const { tx, tz, height, at } = staff
  const phase = (station * 0.71 + dir * 1.83) % (2 * Math.PI)
  const slack = Math.min(
    0.5 + 0.49 * Math.sin(station * 0.37 - dir * 1.2),
    Math.max(0, (((height - inset) * Math.cos(staff.lean) - clearance) / size - trough) / 0.534),
  )
  const reach = (taper ? 1.4 : 1.62) - 0.23 * slack
  const skew = 0.24 + 0.35 * Math.cos(phase)
  // Pull the first few rows into folds radiating from the two ties.
  // Bake both the relief and the shadow into the shared mesh. The hoist
  // stays pinned and the free end is left to the travelling wave.
  const tension = 0.78 + 0.16 * Math.cos(phase) - 0.22 * slack
  const gust = (station * 0.064) % (2 * Math.PI)
  return (u: number, v: number) => {
    // Collapse the rows at the pennant tip, including their wind phases.
    const seam = taper ? v + (0.5 - v) * u : v
    const p = at(height - inset - seam * size)
    const fold = 9.2 * u + phase + 1.8 * seam
    const d = dir * size * u * (reach - slack * seam * 0.21 - 0.053 * Math.sin(fold))
    const root = Math.max(0, 1 - u * 1.65)
    const pleat = 11 * u * root * root * tension
    const fan = 12 * u - 8 * Math.min(seam, 1 - seam) + 0.42 * Math.sin(phase)
    const a = size * (u * (skew + 0.105 * Math.sin(fold + 0.4 * seam)) + .074 * pleat * Math.sin(fan))
    const shade = 1 - pleat * (.18 - .16 * Math.cos(fan))
    const drop = u * (0.115 + 0.48 * slack + 0.13 * (1 - u) + 0.063 * Math.sin(fold))
    return [
      p.x + tx * a - tz * d,
      p.y - size * drop,
      p.z + tz * a + tx * d,
      phase,
      tx * size,
      tz * size,
      u,
      seam,
      dir,
      slack,
      gust,
      shade,
    ]
  }
}

// Used in the colour and shadow passes. Wind travels down the road
// through groups of flags, with a different response for each cut of
// cloth. Zero free length pins the hoist or a banner's entire top edge.
export const windVertex = `
  #include <begin_vertex>
  float freeEdge = fly.x;
  float seam = cut.x;
  float side = cut.y;
  float slack = cut.z;
  float gust = sin(cut.w - seconds * 1.48 + .37 * sin(seconds * 2.13 + cut.w));
  float ripple = fly.y + freeEdge * (8.5 + 2. * slack) - seconds * (6.1 - 1.6 * slack)
               + seam * (1.3 + .7 * gust) + .69 * gust;
  // The loose corner follows the gust after the upper hem. A lull
  // lets the fly roll back towards the staff. Keep a hanging banner's
  // crossbar horizontal and the point of a pennant sewn together.
  float tip = freeEdge * freeEdge;
  float roll = abs(side) * tip * (.5 - .5 * gust) * (.58 + .42 * slack);
  ripple -= roll * (1.45 + .95 * seam);
  float curl = ripple * 1.87 + fly.y * .73 + seam * 1.61 - .61 * gust;
  float wave = sin(ripple);
  float crease = sin(curl);
  float lift = (.122 + .053 * slack) * gust;
  vec2 normal = fly.zw;
  vec2 span = vec2(-normal.y, normal.x) * side;
  float twist = cos(ripple + .16);
  float gather = roll * (.18 + .22 * seam + .11 * twist);
  transformed.xz += normal * (freeEdge * (.175 * wave + .063 * crease) + tip * .12 * gust + .21 * roll);
  transformed.xz += span * (freeEdge * (lift * .52 - .045 * wave) - tip * .035 * crease - gather);
  transformed.y += length(normal) * freeEdge * (lift * abs(side) + .081 * wave + .053 * tip * crease);
  // Light catches the convex side. Keep the recessed fold
  // darker, even with bright white cloth against a sunlit sky.
  float ridge = max(0., twist - .42 * crease);
  vFold = .77 + .32 * twist - .19 * crease + .07 * gust - .08 * seam
        + .15 * ridge * ridge - .16 * gather;
`

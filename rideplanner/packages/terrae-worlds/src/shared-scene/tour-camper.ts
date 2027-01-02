import { masonry } from './highland-models'
import type { Point } from './frontier-models'

// Coachbuilt motorhome, cab facing down the climb. Only pure white takes
// the instance colour, so the awning, belt line and luton match the club.
export function camper() {
  const { block, quad, tri, finish } = masonry()
  const trim = '#ffffff',
    shell = '#f9f6ec',
    rim = '#cbced0',
    tyre = '#292736',
    glass = '#244457',
    stripe = '#52728b'
  block(0.04, 0, 0, 6.58, 0.018, 2.52, '#60595a')
  block(0.06, 0.32, 0, 6.37, 0.36, 2.24, tyre)
  block(0.78, 0.53, 0, 5.08, 2.51, 2.34, shell)
  block(0.77, 3.04, 0, 5.04, 0.09, 2.31, rim)
  block(0.85, 3.13, 0, 1.22, 0.19, 0.94, shell, 0.88)
  block(2.26, 3.14, -0.2, 0.61, 0.12, 0.66, glass)
  // Recessed windscreen under the raised bed, bonnet, grille and lights.
  block(-2.28, 0.53, 0, 1.96, 0.79, 2.14, shell)
  block(-2.19, 1.3, 0, 1.5, 0.87, 2.04, glass, 0.84)
  block(-3.28, 0.6, 0, 0.1, 0.49, 1.05, tyre)
  for (const h of [0.73, 0.91, 1.06]) block(-3.344, h, 0, 0.036, 0.034, 0.92, rim)
  block(-2.48, 2.13, 0, 1.77, 0.8, 2.34, shell, 0.89)
  block(-2.42, 2.93, 0, 1.57, 0.1, 2.06, rim)
  block(-3.36, 2.28, 0, 0.036, 0.224, 1.7, trim)
  for (const sign of [-1, 1]) {
    block(-3.26, 0.86, 0.814 * sign, 0.126, 0.24, 0.47, '#fff5b4')
    block(-2.77, 1.52, 1.19 * sign, 0.195, 0.34, 0.21, tyre)
    block(-2.36, 1.25, sign, 0.08, 0.91, 0.066, shell)
    block(-2.03, 1.02, 1.084 * sign, 0.17, 0.061, 0.036, tyre)
    block(-2.57, 2.34, 1.143 * sign, 0.79, 0.34, 0.062, glass)
    block(0.76, 0.91, 1.18 * sign, 5.07, 0.227, 0.047, trim)
    block(0.76, 1.19, 1.184 * sign, 5.07, 0.078, 0.045, stripe)
    block(2.98, 0.59, 1.19 * sign, 0.24, 0.22, 0.07, '#ba2339')
    // Build the side facing +Z, then reflect both the points and the
    // winding for the opposite side. Single-sided glass and hubcaps
    // must read correctly on either shoulder of the road.
    function panel(a: Point, b: Point, c: Point, d: Point, ink: string) {
      if (sign > 0) quad(a, b, c, d, ink)
      else quad(d, c, b, a, ink)
    }
    function face(a: Point, b: Point, c: Point, ink: string) {
      if (sign > 0) tri(a, b, c, ink)
      else tri(c, b, a, ink)
    }
    // A dark rubber seal around two windows. The upper panes catch
    // the sky, with the blind falling a little lower at the rear.
    for (const x of [-.96, 2.18]) {
      block(x, 1.57, 1.175 * sign, 1.26, .843, .07, tyre)
      const glassAt = (dx: number, y: number): Point => [x + dx, y, sign * 1.219]
      const blind = x < 0 ? 2.27 : 2.16
      panel(glassAt(-.57, 1.63), glassAt(.57, 1.63), glassAt(.57, 1.91), glassAt(-.57, 2.06), glass)
      panel(glassAt(-.57, 2.06), glassAt(.57, 1.91), glassAt(.57, blind), glassAt(-.57, blind), '#477891')
      panel(glassAt(-.57, blind), glassAt(.57, blind), glassAt(.57, 2.35), glassAt(-.57, 2.35), '#bed1d1')
      block(x, 1.59, 1.23 * sign, .046, .79, .027, rim)
      block(x, 1.55, 1.222 * sign, 1.3, .04, .056, stripe)
    }
    block(.398, .43, 1.19 * sign, .92, 2.11, .07, rim)
    block(.398, .48, 1.23 * sign, .812, 2.02, .04, shell)
    block(.398, 1.61, 1.271 * sign, .53, .73, .02, glass)
    block(.694, 1.21, 1.28 * sign, .073, .19, .03, tyre)
    // One pitched cloth. Adjacent stripes meet at the seam, with no
    // buried end caps. Close the underside for the view from the bike.
    for (let i = 0; i < 11; i++) {
      const left = -1.55 + i * .38, right = left + .38
      const a: Point = [left, 2.83, 1.164 * sign], b: Point = [right, 2.83, 1.164 * sign]
      const c: Point = [right, 2.65, 2.19 * sign], d: Point = [left, 2.65, 2.19 * sign]
      const ink = i % 2 ? shell : trim
      panel(a, d, c, b, ink)
      panel(a, b, c, d, ink)
      const hem = (u: number, y: number): Point => [left + u * .38, y, 2.19 * sign]
      const e = hem(.13, 2.46), f = hem(.87, 2.46)
      panel(e, f, c, d, ink)
      face(hem(0, 2.52), e, d, ink)
      face(f, hem(1, 2.52), c, ink)
    }
    block(.54, 2.62, 2.15 * sign, 4.18, .042, .054, stripe)
    for (const x of [-1.46, 2.55]) block(x, 0, 2.13 * sign, .04, 2.66, .04, rim)
    for (const x of [-2.32, 2.02]) {
      const at = (i: number, r: number, d: number): Point => [
        x + r * Math.cos((i * Math.PI) / 6),
        .428 + r * Math.sin((i * Math.PI) / 6),
        sign * d,
      ]
      for (let i = 0; i < 12; i++) {
        panel(at(i, .43, .91), at(i + 1, .43, .91), at(i + 1, .43, 1.24), at(i, .43, 1.24), tyre)
        panel(at(i, .43, 1.24), at(i + 1, .43, 1.24), at(i + 1, .25, 1.24), at(i, .25, 1.24), tyre)
        panel(at(i, .25, 1.24), at(i + 1, .25, 1.24), at(i + 1, .205, 1.26), at(i, .205, 1.26), rim)
        face(at(i, .205, 1.26), at(i + 1, .205, 1.26), at(0, 0, 1.275), i % 2 ? '#566375' : '#aeb8bf')
        if (i % 2 === 0) face(at(i, .082, 1.28), at(i + 2, .082, 1.28), at(0, 0, 1.30), '#e4e6df')
      }
    }
  }
  return finish()
}

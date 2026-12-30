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
    for (const x of [-0.96, 2.18]) {
      block(x, 1.57, 1.175 * sign, 1.26, 0.843, 0.07, tyre)
      block(x, 1.63, 1.21 * sign, 1.15, 0.72, 0.041, glass)
      block(x, 2.16, 1.242 * sign, 1.13, 0.14, 0.012, stripe)
      block(x, 1.59, 1.25 * sign, 0.05, 0.79, 0.036, rim)
    }
    block(0.398, 0.43, 1.19 * sign, 0.92, 2.11, 0.07, rim)
    block(0.398, 0.48, 1.23 * sign, 0.812, 2.02, 0.04, shell)
    block(0.398, 1.61, 1.271 * sign, 0.53, 0.73, 0.02, glass)
    block(0.694, 1.21, 1.28 * sign, 0.073, 0.19, 0.03, tyre)
    // Raised roll-out awning with a scalloped edge and two telescopic legs.
    for (let i = 0; i < 11; i++) {
      const x = -1.38 + i * 0.39
      block(x, 2.64, 1.68 * sign, 0.39, 0.066, 1.03, i % 2 ? shell : trim)
      block(x, 2.47, 2.19 * sign, 0.39, 0.2, 0.035, i % 2 ? shell : trim)
    }
    for (const x of [-1.46, 2.55]) block(x, 0, 2.13 * sign, 0.04, 2.67, 0.04, rim)
    for (const x of [-2.32, 2.02]) {
      const at = (i: number, r: number, d: number): Point => [
        x + r * Math.cos((i * Math.PI) / 6),
        0.428 + r * Math.sin((i * Math.PI) / 6),
        sign * d,
      ]
      for (let i = 0; i < 12; i++) {
        quad(at(i, 0.43, 0.91), at(i + 1, 0.43, 0.91), at(i + 1, 0.43, 1.24), at(i, 0.43, 1.24), tyre)
        quad(at(i, 0.43, 1.24), at(i + 1, 0.43, 1.24), at(i + 1, 0.244, 1.24), at(i, 0.244, 1.24), tyre)
        tri(at(i, 0.244, 1.24), at(i + 1, 0.244, 1.24), at(0, 0, 1.255), rim)
      }
    }
  }
  return finish()
}

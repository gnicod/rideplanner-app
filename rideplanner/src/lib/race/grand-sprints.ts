import type { JerseyPalette } from './jerseys'

// Game lines on the shortened race profiles. Fractions are measured on
// the whole stage, not on the part left when a rider joins mid-course.
// Pick rolling sectors clear of the main summits and landmark approaches.
// [] marks an individual time trial. Its splits come from ttCheckpoints.
const giro: Record<string, readonly number[]> = {
  'gt-miramare': [0.466],
  'gt-koper': [0.527],
  'gt-canova': [0.339],
  'gt-misano': [0.264, 0.717],
  'gt-sibillini': [0.518],
  'gt-lanciano': [0.39],
  'gt-campo': [],
  'gt-napoli': [0.717],
  'gt-livata': [0.451],
  'gt-norcia': [0.571],
  'gt-mugello': [0.719],
  'gt-due-santi': [0.341],
  'gt-reggio': [0.263, 0.734],
  'gt-bobbio': [0.61],
  'gt-milano': [],
  'gt-aprica': [0.067],
  'gt-veneto': [0.517],
  'gt-campiglio': [0.47],
  'gt-sacile': [0.553],
  'gt-zoncolan': [0.472],
  'gt-colosseo': [0.274, 0.689],
}

const tour: Record<string, readonly number[]> = {
  'gt-carlisle': [0.539],
  'gt-mersey': [0.69],
  'gt-cardiff': [0.25],
  'gt-cherbourg': [0.321],
  'gt-plumelec': [0.336],
  'gt-angers': [0.371, 0.785],
  'gt-chambord': [],
  'gt-forge': [0.206],
  'gt-colombier': [0.41],
  'gt-sallanches': [0.319],
  'gt-saisies': [0.459],
  'gt-valence': [0.377, 0.737],
  'gt-peyrou': [0.518],
  'gt-mende': [0.713],
  'gt-albi': [0.426],
  'gt-capitole': [],
  'gt-pau': [0.431],
  'gt-portet': [0.48], // Approach to Luz-Saint-Sauveur, before the Tourmalet ramp.
  'gt-laruns': [0.075],
  'gt-libourne': [0.329, 0.677],
  'gt-sacre-coeur': [0.213],
}

export function grandSprintPlan(key: string | undefined, length: number, offset = 0): SprintPlan | undefined {
  if (!key) return
  const routes = Object.hasOwn(giro, key) ? giro : tour
  if (!Object.hasOwn(routes, key)) return
  const lines = routes[key]
  // Keep the final kilometre for the finish, including on short trainer
  // profiles. Leave a run-in and recovery space between consecutive lines.
  const sprintsAt: number[] = []
  for (const fraction of lines) {
    const line = Math.min(Math.max(350, Math.round(length * fraction)), Math.floor(length) - 1250)
    if (line - offset < 350 || (sprintsAt.length && line - offset - sprintsAt[0] < 1600)) continue
    sprintsAt.push(line - offset)
  }
  return { sprintsAt, palette: routes === giro ? 'giro' : 'tour' }
}

export interface SprintPlan {
  sprintsAt: number[]
  palette: JerseyPalette
}

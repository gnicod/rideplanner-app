import { crestFraction, passProfiles } from '../../race-profiles'
import type { tourSites } from './tour-sites'

export type Stage = keyof typeof tourSites
type Day = [shout: string, colour: 'pink' | 'yellow', type: 'road' | 'hill' | 'pass' | 'city', ...centres: number[]]

// Centres follow the ramps of the compressed profiles. The width of each
// gathering is measured in metres so a 45 minute ride keeps open countryside.
export const banks: Record<Stage, Day> = {
  'gt-miramare': ['TRIESTE', 'pink', 'hill', 0.278, 0.551],
  'gt-koper': ['DAJMO!', 'pink', 'hill', 0.356, 0.587],
  'gt-canova': ['VENETO', 'pink', 'hill', 0.537, 0.935],
  'gt-misano': ['MISANO', 'pink', 'road', 0.235, 0.678],
  'gt-sibillini': ['SIBILLINI', 'pink', 'pass', 0.638, 0.737, 0.825, 0.919],
  'gt-lanciano': ['ABRUZZO', 'pink', 'hill', 0.162, 0.856],
  'gt-campo': ['CAMPO', 'pink', 'pass', 0.607, 0.747, 0.844, 0.95],
  'gt-napoli': ['JAMMÈ!', 'pink', 'hill', 0.161, 0.667],
  'gt-livata': ['LIVATA', 'pink', 'pass', 0.605, 0.756, 0.87],
  'gt-norcia': ['NORCIA', 'pink', 'hill', 0.26, 0.649],
  'gt-mugello': ['MUGELLO', 'pink', 'pass', 0.259, 0.454],
  'gt-due-santi': ['ZERI', 'pink', 'pass', 0.157, 0.671, 0.798, 0.916],
  'gt-reggio': ['EMILIA', 'pink', 'road', 0.12, 0.7],
  'gt-bobbio': ['BOBBIO', 'pink', 'pass', 0.164, 0.535, 0.795, 0.868, 0.934],
  'gt-milano': ['MILANO', 'pink', 'city', 0.294, 0.632],
  'gt-aprica': ['APRICA', 'pink', 'pass', 0.151, 0.445, 0.534, 0.854, 0.938],
  'gt-veneto': ['DAI VO’!', 'pink', 'hill', 0.555, 0.752],
  'gt-campiglio': ['BRENTA', 'pink', 'pass', 0.183, 0.607, 0.756, 0.847, 0.924],
  'gt-sacile': ['FRIULI', 'pink', 'hill', 0.076, 0.656],
  'gt-zoncolan': ['ZONCOLAN', 'pink', 'pass', 0.555, 0.65, 0.741, 0.825, 0.925],
  'gt-colosseo': ['DAJE!', 'pink', 'city', 0.252, 0.645, 0.862],

  'gt-carlisle': ['CUMBRIA', 'yellow', 'hill', 0.24, 0.491],
  'gt-mersey': ['GO GO!', 'yellow', 'hill', 0.161, 0.472],
  'gt-cardiff': ['CYMRU', 'yellow', 'hill', 0.356, 0.533, 0.779],
  'gt-cherbourg': ['LA HAGUE', 'yellow', 'hill', 0.155, 0.536, 0.76],
  'gt-plumelec': ['BREIZH', 'yellow', 'hill', 0.161, 0.462, 0.917],
  'gt-angers': ['ANJOU', 'yellow', 'hill', 0.145, 0.565],
  'gt-chambord': ['LOIRE', 'yellow', 'road', 0.293, 0.618],
  'gt-forge': ['CREUSOT', 'yellow', 'hill', 0.257, 0.675, 0.764],
  'gt-colombier': ['BUGEY', 'yellow', 'pass', 0.508, 0.632, 0.775, 0.866, 0.928],
  'gt-sallanches': ['SAVOIE', 'yellow', 'pass', 0.316, 0.451, 0.617, 0.694],
  'gt-saisies': ['SAISIES', 'yellow', 'pass', 0.154, 0.346, 0.692, 0.781, 0.916],
  'gt-valence': ['DRÔME', 'yellow', 'road', 0.153, 0.315, 0.705],
  'gt-peyrou': ['HÉRAULT', 'yellow', 'road', 0.261, 0.448],
  'gt-mende': ['LOZÈRE', 'yellow', 'pass', 0.514, 0.793, 0.876, 0.931],
  'gt-albi': ['TARN', 'yellow', 'hill', 0.249, 0.454, 0.661],
  'gt-capitole': ['TOLOSA', 'yellow', 'city', 0.256, 0.626],
  'gt-pau': ['BÉARN', 'yellow', 'road', 0.36, 0.694],
  'gt-portet': ['PORTET', 'yellow', 'pass', 0.232, 0.55, 0.678, 0.747, 0.849, 0.928],
  'gt-laruns': ['AUPA!', 'yellow', 'pass', 0.245, 0.453, 0.52, 0.579, 0.649, 0.789],
  'gt-libourne': ['GIRONDE', 'yellow', 'road', 0.264, 0.639],
  'gt-sacre-coeur': ['PARIS', 'yellow', 'city', 0.179, 0.549, 0.583, 0.846],
}

export function crowdBanks(key: Stage, total: number) {
  const [, , type, ...centres] = banks[key]
  const half = type === 'pass' ? 209 : type === 'hill' ? 103 : 72
  // Keep the existing gatherings and fill gaps on the run-up to a
  // pass. Share the space at the midpoint on shorter timed courses.
  const profile = passProfiles[key]
  const peaks = profile ? Object.values(profile.peaks).map(i => i / profile.grades.length)
    : key === 'gt-portet' ? [crestFraction(key, 'Col du Soulor')!, crestFraction(key, 'Hourquette d’Ancizan')!]
    : key === 'gt-mende' ? [crestFraction(key, 'Mont Aigoual')!] : []
  for (const peak of peaks) {
    const at = peak - 43 / total
    if (at * total <= 100 || (1 - at) * total <= 160) continue
    if (centres.every(f => Math.abs(f - at) * total > half * 0.52)) centres.push(at)
  }
  centres.sort((a, b) => a - b)
  return centres.map((f, i) => {
    const centre = f * total
    // Split neighbouring bends at their midpoint on the shortest rides.
    const from = Math.max(100, centre - half, (((centres[i - 1] ?? 0) + f) * total) / 2)
    const to = Math.min(total - 160, centre + half, (((centres[i + 1] ?? 1) + f) * total) / 2)
    return { from, to, centre }
  })
}

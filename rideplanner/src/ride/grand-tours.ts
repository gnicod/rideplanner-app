import type { ScenicStyle } from '../../packages/terrae-worlds/scenery'
import { passProfiles, previousCols } from '../../packages/terrae-worlds/race-profiles'
import { portetGrades, tourmalet } from '../../packages/terrae-worlds/portet-profile'
import { segmentSpeed, type Rider } from '../lib/ride-time'
import type { TourCourse } from './scenic-tours'
import type { StageRaceDuration } from './world-stage-races'

type Setting = Extract<ScenicStyle, object>

// Each grade (%) covers one equal-distance sector. Keep the sequence intact even
// on short rides, especially descents after the decisive climb and summit ramps.
function day(name: string, region: Setting['region'], biome: Setting['biome'], landmark: Setting['landmark'],
  lat: number, lng: number, altitude: number, grades: number[], format: TourCourse['format'] = 'road') {
  return { name, style: { region, biome, landmark }, lat, lng, altitude, grades, format }
}

export interface GrandTour {
  id: string
  name: string
  cover: string
  via: string
  stages: ReturnType<typeof day>[]
}

// Original miniature courses. Stage order and finish terrain informed by
// https://www.giroditalia.it/en/the-route/ and https://www.letour.fr/en/overall-route
export const GRAND_TOURS: GrandTour[] = [
  {
    id: 'giro-2027', name: 'Giro delle Terre 2027', cover: 'dolomites', via: 'Trieste · Aprica · Zoncolan · Roma',
    stages: [
      day('Trieste · Carso', 'garraf', 'atlantic', 'gt-miramare', 45.65, 13.77, 32, [1,4,5,-6,-3,2,6,-5,4,-4,-2,0]),
      day('Ljubljana → Koper', 'tossa', 'atlantic', 'gt-koper', 45.55, 13.73, 230, [3,-4,4,-3,5,-5,2,-3,3,-6,-2,0]),
      day('Possagno · Tempio', 'montseny', 'tuscany', 'gt-canova', 45.85, 11.88, 130, [0,1,-1,0,0,1,3,-3,0,2,5]),
      day('Misano · Adriatico', 'maresme', 'atlantic', 'gt-misano', 43.96, 12.69, 16, [0,0.4,-0.4,0,0.6,-0.6,0,0.3,-0.3,0]),
      day('Sibillini · Sassotetto', 'faucille', 'alps', 'gt-sibillini', 43.02, 13.23, 780, [1,3,-3,4,-4,1,5,7,9,7,8]),
      day('Abruzzo · Lanciano', 'cingles', 'provence', 'gt-lanciano', 42.23, 14.39, 170, [2,5,-4,1,-3,5,-5,3,-2,6,2]),
      day('Sulmona → Campo di Giove', 'sapins', 'alps', 'gt-campo', 42.01, 14.04, 680, [0,1,0,-1,1,4,5,6,5,5], 'itt'),
      day('Golfo di Napoli', 'tossa', 'atlantic', 'gt-napoli', 40.84, 14.25, 360, [2,4,3,-6,-5,-3,-1,0,1,-1,0,0]),
      day('Subiaco · Monte Livata', 'sapins', 'alps', 'gt-livata', 41.93, 13.13, 930, [4,-5,2,5,-4,0,6,8,7,6,9,5]),
      day('Umbria · Norcia', 'montseny', 'tuscany', 'gt-norcia', 42.79, 13.09, 540, [4,-3,6,-5,3,-2,5,-6,3,1]),
      day('Toscana · Mugello', 'montseny', 'tuscany', 'gt-mugello', 43.99, 11.37, 310, [1,2,5,6,-6,4,-5,-4,0,1,-1,0]),
      day('Zeri · Due Santi', 'herisson', 'alps', 'gt-due-santi', 44.37, 9.77, 820, [2,6,-5,-2,4,-4,3,8,6,9,6]),
      day('Pianura · Reggio Emilia', 'clairvaux', 'jura', 'gt-reggio', 44.7, 10.63, 360, [3,-2,2,-5,-4,-2,-1,0,0,0]),
      day('Lombardia · Piani di Bobbio', 'gardena', 'alps', 'gt-bobbio', 45.96, 9.5, 1080, [5,7,-6,6,-7,4,8,-6,3,8,11,7]),
      day('Monza → Milano', 'milano', 'city', 'gt-milano', 45.52, 9.22, 160, [0.4,-0.6,0,-0.55,0.5,-1,0,0.2,-0.4,0], 'itt'),
      day('Valtellina · Aprica', 'galibier', 'alps', 'gt-aprica', 46.15, 10.15, 950, [1,8,10,-8,-5,9,12,8,-9,-6,5,7,4]),
      day('Colli Euganei · Vo’', 'montseny', 'tuscany', 'gt-veneto', 45.33, 11.64, 56, [0,0,1,-1,0,0,6,-5,8,-7,1]),
      day('Brenta · Madonna di Campiglio', 'gardena', 'dolomites', 'gt-campiglio', 46.23, 10.83, 1060, [3,6,5,-6,-4,1,4,7,6,8,5,3]),
      day('Friuli · Sacile', 'chalain', 'jura', 'gt-sacile', 45.95, 12.5, 380, [4,5,-6,-4,-2,0,0,0,7,-6,5,-6,0]),
      day('Carnia · Monte Zoncolan', 'gardena', 'dolomites', 'gt-zoncolan', 46.5, 12.93, 1130, [1,6,-5,7,-6,2,9,13,16,12,14,9]),
      day('Roma · Via dei Fori', 'roma', 'city', 'gt-colosseo', 41.89, 12.49, 40, [0.5,0,-0.55,0,0.5,0,-0.55,0,0.5,0,-0.55,0]),
    ],
  },
  {
    id: 'regions-2027', name: 'Tour des Régions 2027', cover: 'alps', via: 'Édimbourg · Grand Colombier · Portet · Paris',
    stages: [
      day('Scottish Borders · Carlisle', 'dales', 'scotland', 'gt-carlisle', 55.02, -2.94, 150, [1,2,3,-3,-2,1,-1,0,-1,0,0]),
      day('Lake District · Liverpool', 'dales', 'dales', 'gt-mersey', 54.59, -3.13, 110, [4,7,-6,3,-4,5,-5,-2,0,1,-1,0]),
      day('Welsh Valleys · Cardiff', 'dales', 'dales', 'gt-cardiff', 51.49, -3.18, 180, [3,-4,6,-4,4,-3,7,-6,8,-7,-3,0]),
      day('Cotentin · Cherbourg', 'garraf', 'atlantic', 'gt-cherbourg', 49.64, -1.62, 70, [2,4,-5,0,4,-3,6,-5,3,-4,1]),
      day('Bretagne · Plumelec', 'herisson', 'ardennes', 'gt-plumelec', 47.84, -2.64, 90, [1,4,-4,2,-2,5,-4,3,-3,2,8]),
      day('Loire · Angers', 'clairvaux', 'ardennes', 'gt-angers', 47.47, -0.55, 70, [1,3,-3,1,2,-2,4,-4,0,1,0]),
      day('Blois → Chambord', 'sapins', 'ardennes', 'gt-chambord', 47.62, 1.52, 95, [0,0.6,-0.55,0,1,-1,0.2,0,0,0], 'itt'),
      day('Bourgogne · Le Creusot', 'montseny', 'jura', 'gt-forge', 46.8, 4.42, 320, [1,-1,2,4,-5,3,-3,6,-5,7,-4,2]),
      day('Jura · Grand Colombier', 'faucille', 'jura', 'gt-colombier', 45.9, 5.76, 990, [0,2,4,-4,1,6,10,7,4,11,8,9]),
      day('Annecy → Sallanches', 'galibier', 'alps', 'gt-sallanches', 45.93, 6.63, 850, [1,6,8,-7,3,9,-8,6,10,-8,-5,0]),
      day('Beaufortain · Les Saisies', 'gardena', 'alps', 'gt-saisies', 45.76, 6.54, 1180, [4,7,-6,8,6,-8,-3,5,8,7,6,5]),
      day('Rhône · Valence', 'chalain', 'provence', 'gt-valence', 44.93, 4.89, 240, [1,2,-3,-2,0,1,-1,-1,0,0,0]),
      day('Garrigue · Montpellier', 'cingles', 'provence', 'gt-peyrou', 43.61, 3.88, 180, [2,-2,1,-3,1,0,-1,0,0.5,-0.55,0]),
      day('Mende · Croix Neuve', 'baume', 'catalunya', 'gt-mende', 44.51, 3.5, 720, [1,4,3,-8,6,2,7,-6,-2,3,10,-1]),
      day('Tarn · Albi', 'herisson', 'catalunya', 'gt-albi', 43.93, 2.15, 360, [3,-4,5,-6,2,4,-4,3,-3,-2,0]),
      day('Toulouse · Ville rose', 'toulouse', 'city', 'gt-capitole', 43.6, 1.44, 150, [0,1,2,-2,-1,0,0.5,-0.55,0,0], 'itt'),
      day('Piémont · Pau', 'dales', 'pyrenees', 'gt-pau', 43.3, -0.37, 190, [0,1,-1,2,-2,1,-1,2,-1,0,0]),
      day('Saint-Lary · Col du Portet', 'galibier', 'pyrenees', 'gt-portet', 42.83, 0.24, 1640, portetGrades),
      day('Ossau · Laruns', 'gardena', 'pyrenees', 'gt-laruns', 42.99, -0.43, 950, [3,9,-7,8,-6,5,9,11,7,-9,-7,-4,0]),
      day('Vignes · Libourne', 'montseny', 'tuscany', 'gt-libourne', 44.91, -0.24, 75, [1,2,-2,0,1,-2,0,1,-1,0,0]),
      day('Paris · 2 × Montmartre → 2 × Champs-Élysées', 'paris', 'city', 'gt-sacre-coeur', 48.87, 2.3, 42, [0,1,-1,0,0,0,5,8,-3,-6,-4,0,5,8,-3,-6,-4,0,0,0,0,0,0,0]),
    ],
  },

]

const legacyPortet = [0,2,6,8,-7,-4,1,7,9,8,11,9,10]
const legacyMende = [2,4,-4,3,-2,5,-6,0,9,12,11,-1]

export function grandStages(tour: GrandTour, minutes: StageRaceDuration, rider: Rider) {
  return tour.stages.map(({ grades, style }, i) => {
    const updated = passProfiles[style.landmark ?? '']
    const secondsPerMetre = (updated?.grades ?? grades).reduce((sum, grade) => sum + 1 / segmentSpeed(rider, grade / 100), 0)
    const metres = Math.round(minutes * 60 / secondsPerMetre)
    const version = style.region === 'paris' ? '-double-montmartre' : style.landmark === 'gt-mende' ? '-navacelles'
      : style.landmark === 'gt-portet' ? '-tourmalet'
      : previousCols[style.landmark ?? ''] ? '-crests' : updated ? '-cols' : ''
    return grandCourse(`tour-${tour.id}-${i + 1}-${metres}${version}`)!
  })
}

// Store sector metres in each route ID so resumed races and solo rides stay
// identical across FTP changes. Keep this edition's profiles immutable.
export function grandCourse(id: string): TourCourse | undefined {
  const match = /^tour-([a-z]+-2027)-(\d{1,2})-(\d{1,5})(-double-montmartre|-montmartre|-navacelles|-tourmalet|-cols|-crests)?$/.exec(id)
  if (!match) return
  const tour = GRAND_TOURS.find(t => t.id === match[1])
  const stage = tour?.stages[Number(match[2]) - 1]
  const metres = Number(match[3])
  if (!stage || !metres || metres > 10000) return
  const { name, style, lat, lng, altitude, format } = stage
  const circuit = match[4] === '-double-montmartre'
  if ((circuit || match[4] === '-montmartre') && style.region !== 'paris') return
  if (match[4] === '-navacelles' && style.landmark !== 'gt-mende') return
  const crossing = match[4] === '-tourmalet'
  if (crossing && style.landmark !== 'gt-portet') return
  // Keep the original elevation profiles for saves made before these revisions.
  let grades = stage.grades
  if (match[4] === '-cols' || match[4] === '-crests') {
    const key = style.landmark ?? ''
    const profile = passProfiles[key]
    const previous = previousCols[key]
    if (!profile || (match[4] === '-crests' && !previous)) return
    grades = match[4] === '-cols' && previous ? previous : profile.grades
  }
  if (!crossing && style.landmark === 'gt-portet') grades = legacyPortet
  if (match[4] === '-montmartre') grades = [0,1,-1,0,0,1,-1,0,0,0,1,2,5,8,2,-6,-6,-5,-1,0,0,0,0,0]
  if (!match[4] && style.landmark === 'gt-mende') grades = legacyMende
  if (!match[4] && style.region === 'paris') grades = [1,-1,0,1,-1,0,1,-1,0,1,-1,0]
  const heights = [altitude]
  for (const grade of grades) heights.push(heights.at(-1)! + metres * grade / 100)
  // Shift the whole profile together. The pass reads 2,115 m in the
  // HUD at every duration without changing a gradient or riding time.
  const offset = crossing ? tourmalet.altitude - heights[tourmalet.sector] : Math.max(0, 5 - Math.min(...heights))
  const landscape = ({
    garraf: 'coast', maresme: 'coast', tossa: 'coast', dales: 'dales',
    montseny: 'massif', cingles: 'massif',
  } as Record<string, TourCourse['landscape']>)[style.region] ?? 'jura'
  return {
    id, name: !circuit && style.region === 'paris' ? 'Paris · Montmartre → Champs-Élysées' : name,
    style: circuit ? { ...style, parisCircuit: true } : style,
    lat, lng, format, landscape, sectorM: metres,
    heights: heights.map(h => h + offset), km: metres * grades.length / 1000,
    bend: ['roma', 'paris', 'toulouse', 'milano', 'madrid'].includes(style.region) ? 2.8
      : 0.81 + ((Number(match[2]) * 13 + Math.round(lat * 10)) % 41) / 100,
  }
}

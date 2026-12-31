import { hourquetteFraction } from './portet-profile'

// Equal distance sectors for timed stages. The keys in peaks identify the
// top of a ramp (number of complete sectors), before the road drops away.
// Keep the full GPX station on the roadbook entry for the real-world km.
interface Profile {
  grades: number[]
  peaks: Record<string, number>
}

export const passProfiles: Record<string, Profile | undefined> = {
  'gt-bobbio': {
    grades: [
      2, 3, 5, 9, -6, -5, -4, -1, 1, 3, 6, 8, 8, // Ghisallo and Culmine
      -7, -4, 6, -6, -3, 2, 7, 9, -7, -6, 9, // Bura, Miragolo and Alino
      -6, 1, 4, 8, 10, 11,
    ],
    peaks: {
      'Madonna del Ghisallo': 4, 'Culmine di San Pietro': 13, 'Forcella di Bura': 16,
      'Miragolo San Salvatore': 21, Alino: 24,
    },
  },
  'gt-aprica': {
    grades: [
      1, 2, 5, 9, 12, 10, -9, -7, -3, 5, 7, 9, 8, // Mortirolo and Gavia
      -8, -9, -6, -5, -3, 3, 8, 11, 12, -9, -8, -5, 4, 5, // Repeat Mortirolo before Aprica
    ],
    peaks: { 'Passo del Mortirolo': 6, 'Passo di Gavia': 13, 'Passo del Mortirolo (2)': 22 },
  },
  'gt-sacile': {
    grades: [3, 4, -5, -3, 0, 3, 6, 7, 5, -5, -4, -2, -1, 1, 0, 1, 1, -1, 0, 4, 7, -6, 3, 5, -6, -4, 0, 1, 0, 0],
    peaks: { 'Passo della Forcella': 9 },
  },
  'gt-carlisle': {
    grades: [2, 4, -4, -2, -1, 1, 2, -2, 1, 0, 1, -1, 2, -2, 0, 1, -1, 0, -1, 0],
    peaks: { 'Moorfoot Hills': 2 },
  },
  'gt-mersey': {
    grades: [4, 7, -6, -4, -2, 0, 4, 6, -5, 7, -6, -3, -2, 1, -1, 0, 1, -1, 0, 0],
    peaks: { 'Jubilee Tower': 8, 'Forest of Bowland': 10 },
  },
  'gt-cardiff': {
    grades: [3, -4, 5, -4, 4, -3, 2, -3, 4, 6, 7, -6, -5, 5, 8, -7, -4, -2, -1, 0],
    peaks: { 'Bannau Brycheiniog': 11, Rhondda: 15 },
  },
  'gt-colombier': {
    grades: [0, 2, 4, -3, 1, 6, 8, -6, -2, 5, 7, -5, 5, 6, -6, -4, 7, 10, 9, 11],
    peaks: { 'Col du Berthiand': 7, 'Col de Cuvéry': 11, 'Col de Richemond': 14 },
  },
  // The compressed road needs room for the second trip up Domancy
  // and a short descent off Bisanne before the line at Les Saisies.
  'gt-sallanches': {
    grades: [
      3, 5, 6, 8, 8, 7, -7, -6, -6, -4, -2, 1, 2, 7, 9, // Salève and Brison
      -7, -7, -5, -2, 1, 2, 6, 10, -5, 4, 8, 9, // Domancy and Le Bettex
      -8, -8, -5, 8, -7, -4, 9, -6, -2, // Plateau d'Assy and Domancy again
    ],
    peaks: {
      'Le Salève': 6, 'Montée de Brison': 15, 'Côte de Domancy (1)': 23,
      'Montée du Bettex': 27, 'Côte du Plateau d’Assy': 31, 'Côte de Domancy (2)': 34,
    },
  },
  'gt-saisies': {
    grades: [
      5, 7, 8, 9, -7, -6, -4, 3, 6, 7, // Colombière and Croix Fry
      -6, -5, -4, -3, -2, -1, 0, 1, 6, 9, // Forclaz de Queige
      -7, -4, 2, 6, 9, 10, -6, -2, -6, -7, // Col du Pré and Roselend
      6, 7, 9, 10, -6, 3, // Bisanne and the run into the resort
    ],
    peaks: {
      'Col de la Colombière': 4, 'Col de la Croix Fry': 10, 'Col de la Forclaz de Queige': 20,
      'Col du Pré': 26, 'Montée de Bisanne': 34,
    },
  },
  'gt-laruns': {
    grades: [3, 4, -3, 1, 6, 7, 9, 10, -6, 8, -7, -6, -4, 1, 4, 7, 10, 8, -9, -8, -6, -4, 2, 7, 10, 12, -9, -7, -4, 0],
    peaks: { 'Col de Burdincurutcheta': 8, 'Col de Bagargui': 10, 'Col de Soudet': 18, 'Col de Marie Blanque': 26 },
  },
}

// Preserve the first edition of these timed profiles for saved -cols rides.
export const previousCols: Record<string, number[] | undefined> = {
  'gt-bobbio': [5, 7, -5, -4, 3, 5, -6, 4, -6, 3, 7, 11, 9, 3],
  'gt-aprica': [1, 2, 5, 9, 12, 10, -9, -7, -3, 5, 7, 9, 8, -8, -9, -6, -5, -3, -2, -1, 2, 6, 7, 5, 3, 1, 0],
  'gt-sallanches': [3, 7, 8, -7, -6, -3, 1, 4, -6, 5, 8, -7, 6, 10, -8, -6, -3, 0],
  'gt-saisies': [6, 9, -7, 6, 8, -6, -5, -3, -1, 2, 3, 4, 7, 8, -4, -5, 7, 6, 3],
  'gt-laruns': [3, 4, -3, 1, 6, 7, 9, 10, -6, 8, -7, -6, -4, 1, 4, 7, 10, 8, -9, -8, -6, -4, -2, -1, 2, -2, 0, 1, -1, 0],
}

export function crestFraction(site: string, name: string) {
  const profile = passProfiles[site]
  if (profile?.peaks[name]) return profile.peaks[name] / profile.grades.length
  // Existing versions have a fixed 28-sector Pyrenean course and a
  // 12-sector crossing of the Cévennes. Keep the two nearby stops apart.
  if (site === 'gt-portet') {
    if (name === 'Col du Soulor') return 8 / 28
    if (name === 'Hourquette d’Ancizan') return hourquetteFraction
  }
  if (site === 'gt-mende') {
    if (name === 'Col de la Serreyrède') return 0.55
    if (name === 'Mont Aigoual') return 7 / 12
  }
}

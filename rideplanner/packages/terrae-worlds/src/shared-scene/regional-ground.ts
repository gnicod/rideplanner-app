import type { LivingRegion } from '../shared/open-world/living-worlds'

// Colours are converted to linear light once per landscape. The first pair
// describes ground cover in shade and sun, the second the fractured rock.
// The last colour is a local accent, e.g. heather, vine rows or iron seams.
type Pattern =
  | 'alpine'
  | 'pasture'
  | 'chalk'
  | 'moor'
  | 'basalt'
  | 'lava'
  | 'forest'
  | 'sandstone'
  | 'dune'
  | 'terrace'
  | 'vine'
  | 'scrub'
  | 'glacier'
  | 'karst'
  | 'steppe'
  | 'icefield'
  | 'snow'
  | 'agave'
type Profile = {
  pattern: Pattern
  scale: number
  cover: number
  colours: readonly [string, string, string, string, string]
}

function ground(pattern: Pattern, scale: number, cover: number, ...colours: Profile['colours']): Profile {
  return { pattern, scale, cover, colours }
}

// Scale is a frequency in map metres. Keep the existing regional paint
// underneath, especially river meadows, tree lines, fields and snow caps.
export const REGIONAL_GROUND: Record<LivingRegion, Profile> = {
  catalunya: ground('scrub', 1.17, 0.29, '#465428', '#b0aa46', '#736453', '#e5c7a2', '#948448'),
  jura: ground('pasture', 0.94, 0.36, '#285236', '#93b647', '#666774', '#c4bb9b', '#b6c251'),
  alps: ground('alpine', 0.89, 0.38, '#234c42', '#96b04f', '#424661', '#a6a2a3', '#bac9d6'),
  ardennes: ground('pasture', 1.04, 0.36, '#285335', '#9cba4c', '#505761', '#bcac8a', '#c4b955'),
  dales: ground('pasture', 1.15, 0.41, '#45632a', '#b0bd49', '#585861', '#b8b39e', '#dac272'),
  outback: ground('sandstone', 0.71, 0.35, '#9b3422', '#df8036', '#632638', '#d65831', '#9b9b48'),
  canaries: ground('lava', 1.23, 0.28, '#443533', '#a26638', '#292531', '#865947', '#b99245'),
  provence: ground('vine', 1.09, 0.27, '#78673a', '#d8b260', '#8f6f57', '#e0c599', '#675194'),
  japan: ground('forest', 1.21, 0.29, '#113f38', '#779e49', '#484559', '#aa9293', '#bc603c'),
  dolomites: ground('chalk', 0.78, 0.35, '#315632', '#b1b842', '#615467', '#e6c6ad', '#cf9059'),
  atlantic: ground('chalk', 1.14, 0.29, '#43683a', '#acc251', '#606273', '#ede2c2', '#cda554'),
  pyrenees: ground('alpine', 1.01, 0.4, '#24442f', '#a59d35', '#493d53', '#b6a48d', '#bf9339'),
  cappadocia: ground('sandstone', 1.12, 0.31, '#a86947', '#e9b46b', '#8e5344', '#efd1a0', '#86663a'),
  norway: ground('glacier', 0.91, 0.35, '#194538', '#87a238', '#343c56', '#9594a4', '#b1b88a'),
  iceland: ground('basalt', 1, 0.49, '#566124', '#bac22f', '#252232', '#594f5c', '#76532c'),
  tuscany: ground('vine', 1, 0.47, '#98762f', '#eab95b', '#a16e3e', '#e8b26a', '#637025'),
  rockies: ground('forest', 1, 0.47, '#1a493c', '#9d9b3c', '#423b53', '#c4ae9e', '#b75538'),
  utah: ground('sandstone', 1, 0.47, '#99432a', '#e89857', '#782b22', '#ec8653', '#766735'),
  asturias: ground('karst', 1, 0.49, '#26492c', '#9cbb2d', '#474655', '#a6a599', '#686727'),
  china: ground('forest', 0.87, 0.28, '#213e34', '#a37630', '#494052', '#b08363', '#cd4e20'),
  mexico: ground('agave', 1.27, 0.29, '#8a4929', '#c18d3e', '#743747', '#bc7c55', '#48816a'),
  peru: ground('steppe', 1.04, 0.36, '#794530', '#cd9639', '#5c3240', '#c9774b', '#938037'),
  bali: ground('terrace', 1.31, 0.3, '#1e5938', '#9abf3a', '#393740', '#95805b', '#d3c843'),
  patagonia: ground('icefield', 0.77, 0.39, '#795626', '#d6ae50', '#504052', '#b49986', '#ad6844'),
  newzealand: ground('glacier', 1.11, 0.33, '#255730', '#92bc47', '#454759', '#aeaea2', '#9caf55'),
  lapland: ground('snow', 0.76, 0.35, '#96b4e3', '#eaf7ff', '#556788', '#b9ceec', '#bddcef'),
  jordan: ground('sandstone', 0.83, 0.4, '#ae4a36', '#e9a363', '#763043', '#da7954', '#a17d40'),
  egypt: ground('dune', 0.81, 0.39, '#bd753f', '#f3c574', '#a9673a', '#dfb581', '#efd798'),
  sweden: ground('forest', 1.09, 0.31, '#315832', '#a8b94c', '#704f57', '#c39080', '#bd8128'),
  scotland: ground('moor', 0.83, 0.4, '#455022', '#ada233', '#484452', '#9f927e', '#975878'),
  vietnam: ground('terrace', 1.08, 0.32, '#285426', '#b9cf37', '#3b5055', '#84988c', '#e2c43b'),
  nepal: ground('steppe', 1, 0.43, '#214b42', '#889030', '#603543', '#df9363', '#914120'),
  greece: ground('chalk', 1.31, 0.33, '#777432', '#cabb64', '#888072', '#f1daad', '#928432'),
  cape: ground('scrub', 1.34, 0.35, '#444a32', '#a99835', '#684351', '#c1815b', '#b4573b'),
  ardennaise: ground('forest', 1.18, 0.39, '#204936', '#60863a', '#555660', '#a5977a', '#abc34e'),
  flandrienne: ground('pasture', 0.92, 0.47, '#517333', '#a6c357', '#686363', '#bfaa82', '#f0ce50'),
  rio: ground('forest', 1.43, 0.28, '#144834', '#558631', '#544054', '#b0846f', '#93ad2a'),
}

export function groundProfile(id: string) {
  return Object.hasOwn(REGIONAL_GROUND, id) ? REGIONAL_GROUND[id as LivingRegion] : undefined
}

// The stage supplies a region directly. Standalone scenic courses use
// their older route names. Ordinary GPS ribbons have no authored region.
const scenicGround: Record<string, LivingRegion> = {
  gardena: 'dolomites', galibier: 'alps', uluru: 'outback',
  chalain: 'jura', herisson: 'jura', clairvaux: 'jura', sapins: 'jura',
  faucille: 'jura', baume: 'jura', cingles: 'catalunya',
  massif: 'catalunya', coast: 'catalunya', maresme: 'catalunya', garraf: 'catalunya',
  montserrat: 'catalunya', tossa: 'catalunya', montseny: 'catalunya',
}

export function roadGround(id?: string) {
  if (!id) return undefined
  if (id === 'city') return 'city' as const
  return groundProfile(Object.hasOwn(scenicGround, id) ? scenicGround[id] : id)?.colours
}

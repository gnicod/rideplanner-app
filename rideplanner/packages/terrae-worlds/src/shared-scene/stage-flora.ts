import type { Season } from '@terrae/engine/simulation'
import type { tourSites } from './tour-sites'

type Site = keyof typeof tourSites
type Crown =
  | 'oak'
  | 'beech'
  | 'ash'
  | 'orchard-elm'
  | 'holm-oak'
  | 'shade-tree'
  | 'pine'
  | 'parasol'
  | 'cypress'
  | 'fir'
  | 'silver-fir'
  | 'jura-spruce'
  | 'larch'
  | 'wind-larch'

// Canopy at the verge, tree on the bank, meadow, deep leaves and sunlit leaves.
// Each row uses existing species meshes. Different heights open different views
// over the same numbered placements without changing the course's random stream.
type Stand = [avenue: Crown, bank: Crown, grass: string, dark: string, light: string]
export const stageFlora: Record<Site, Stand> = {
  'gt-miramare': ['pine', 'holm-oak', '#bea873', '#315c47', '#779442'],
  'gt-koper': ['cypress', 'pine', '#b5a65f', '#355c46', '#8d9f57'],
  'gt-canova': ['ash', 'cypress', '#adad5d', '#3c6746', '#78933e'],
  'gt-misano': ['parasol', 'pine', '#d0b767', '#44693c', '#96af57'],
  'gt-sibillini': ['beech', 'wind-larch', '#b7ab68', '#425f3c', '#87993e'],
  'gt-lanciano': ['holm-oak', 'pine', '#c69b58', '#4d693d', '#959c55'],
  'gt-campo': ['ash', 'beech', '#a5aa5e', '#3f673a', '#87a54a'],
  'gt-napoli': ['parasol', 'cypress', '#c5af64', '#42643b', '#9dad43'],
  'gt-livata': ['oak', 'beech', '#8eaa65', '#355b46', '#71a352'],
  'gt-norcia': ['orchard-elm', 'holm-oak', '#c4af66', '#506941', '#96a64e'],
  'gt-mugello': ['oak', 'cypress', '#be9e54', '#365d38', '#788b39'],
  'gt-due-santi': ['beech', 'fir', '#87a254', '#2e624c', '#5d8941'],
  'gt-reggio': ['orchard-elm', 'ash', '#beae61', '#596d38', '#92a948'],
  'gt-bobbio': ['beech', 'larch', '#91b458', '#346048', '#86a947'],
  'gt-milano': ['shade-tree', 'ash', '#92ae69', '#405f4d', '#7d9b40'],
  'gt-aprica': ['ash', 'silver-fir', '#80a859', '#235853', '#579750'],
  'gt-veneto': ['holm-oak', 'cypress', '#bdb563', '#445f39', '#859d43'],
  'gt-campiglio': ['beech', 'jura-spruce', '#9ebb65', '#235447', '#599849'],
  'gt-sacile': ['orchard-elm', 'beech', '#97af5e', '#38644c', '#8ca740'],
  'gt-zoncolan': ['ash', 'fir', '#89a659', '#24543e', '#538542'],
  'gt-colosseo': ['parasol', 'cypress', '#c4a967', '#3c6137', '#859441'],

  'gt-carlisle': ['ash', 'oak', '#859e58', '#3e593c', '#769441'],
  'gt-mersey': ['oak', 'ash', '#75964d', '#345940', '#699247'],
  'gt-cardiff': ['beech', 'oak', '#829f59', '#355a3b', '#7a993d'],
  'gt-cherbourg': ['ash', 'pine', '#9fae6c', '#435f4a', '#88a254'],
  'gt-plumelec': ['oak', 'ash', '#92ab59', '#395c43', '#8ea346'],
  'gt-angers': ['shade-tree', 'orchard-elm', '#aeb45e', '#506c38', '#96a546'],
  'gt-chambord': ['beech', 'oak', '#91a453', '#385a38', '#739437'],
  'gt-forge': ['oak', 'beech', '#a9ae67', '#486542', '#809544'],
  'gt-colombier': ['beech', 'silver-fir', '#8dab58', '#2a574d', '#5f8c46'],
  'gt-sallanches': ['shade-tree', 'silver-fir', '#88ae6b', '#28534a', '#629051'],
  'gt-saisies': ['ash', 'wind-larch', '#a7b850', '#326047', '#86ac3b'],
  'gt-valence': ['orchard-elm', 'pine', '#cab362', '#516b3b', '#a1b449'],
  'gt-peyrou': ['shade-tree', 'holm-oak', '#c9ab6a', '#5a6a39', '#97a44e'],
  'gt-mende': ['ash', 'pine', '#b5a75f', '#475f36', '#879141'],
  'gt-albi': ['shade-tree', 'holm-oak', '#c7aa5b', '#4b6538', '#949f44'],
  'gt-capitole': ['shade-tree', 'ash', '#b9ac64', '#476340', '#8f9b44'],
  'gt-pau': ['oak', 'beech', '#91ad5c', '#365937', '#8ba040'],
  'gt-portet': ['beech', 'wind-larch', '#a1a64c', '#345f46', '#729345'],
  'gt-laruns': ['ash', 'silver-fir', '#81ab5f', '#215745', '#518a48'],
  'gt-libourne': ['ash', 'orchard-elm', '#bbb45b', '#506632', '#93a43c'],
  'gt-sacre-coeur': ['shade-tree', 'ash', '#98aa68', '#3d6244', '#819943'],
}

export function standColours(site: Site, season: Season, base: string[]) {
  if (season !== 'summer' && season !== 'spring') return base
  const [, , grass, dark, light] = stageFlora[site]
  return [season === 'spring' ? base[0] : grass, dark, season === 'spring' ? base[2] : light, base[3]]
}

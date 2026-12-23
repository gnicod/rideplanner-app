// Six-theme metadata for the local 3D world showcase ("Col de Belle-Mer"), backed directly by Terrae's shared
// `world-theme` & `world-theme-shader` modules so `world-test` and the Ride app stay 100% in sync.
import { WORLD_THEMES, type WorldTheme } from '@terrae/engine/tooling/shared/world-theme'
import { facetShareOf, tuneThemeLight } from '@terrae/engine/tooling/shared-scene/world-theme-shader'
import type { Light } from '@terrae/engine/tooling/shared-scene/gouache'

export type ArtThemeId = WorldTheme
export { WORLD_THEMES }

export interface ArtThemeSpec {
  id: ArtThemeId
  label: string
  badge: string
  smoothTerrain: boolean
  /** Sea tint override (null = use biome's default `#4C9CBC`) */
  seaHex: string | null
  tune(base: Light, nightShare: number): Light
}

export const ART_THEMES: Record<ArtThemeId, ArtThemeSpec> = {
  facets: {
    id: 'facets',
    label: 'Painted Facets',
    badge: 'Painted Facets · Tourmalet',
    smoothTerrain: false,
    seaHex: null,
    tune: (base, night) => tuneThemeLight(base, 'facets', night),
  },
  ghibli: {
    id: 'ghibli',
    label: 'Sunlit Painterly',
    badge: 'Sunlit Painterly · Ghibli / BotW',
    smoothTerrain: facetShareOf('ghibli') < 0.5,
    seaHex: '#24d8c8',
    tune: (base, night) => tuneThemeLight(base, 'ghibli', night),
  },
  diorama: {
    id: 'diorama',
    label: 'Tabletop Diorama',
    badge: 'Tabletop Diorama · Maquette',
    smoothTerrain: facetShareOf('diorama') < 0.5,
    seaHex: '#22c8be',
    tune: (base, night) => tuneThemeLight(base, 'diorama', night),
  },
  real: {
    id: 'real',
    label: 'Realistic',
    badge: 'Realistic · Natural Relief',
    smoothTerrain: facetShareOf('real') < 0.5,
    seaHex: '#15628c',
    tune: (base, night) => tuneThemeLight(base, 'real', night),
  },
  aquarelle: {
    id: 'aquarelle',
    label: 'Ligne Claire',
    badge: 'Ligne Claire · Moebius',
    smoothTerrain: facetShareOf('aquarelle') < 0.5,
    seaHex: '#1d84ab',
    tune: (base, night) => tuneThemeLight(base, 'aquarelle', night),
  },
  serigraph: {
    id: 'serigraph',
    label: 'Riviera Poster',
    badge: 'Riviera Serigraph',
    smoothTerrain: facetShareOf('serigraph') < 0.5,
    seaHex: '#187c8e',
    tune: (base, night) => tuneThemeLight(base, 'serigraph', night),
  },
  ukiyoe: {
    id: 'ukiyoe',
    label: 'Ukiyo-e',
    badge: 'Ukiyo-e · Woodblock Print',
    smoothTerrain: facetShareOf('ukiyoe') < 0.5,
    seaHex: '#1c5d7e',
    tune: (base, night) => tuneThemeLight(base, 'ukiyoe', night),
  },
  pleinair: {
    id: 'pleinair',
    label: 'Impressionist Oil',
    badge: 'Plein-Air · Oil on Linen',
    smoothTerrain: facetShareOf('pleinair') < 0.5,
    seaHex: '#1d6ea6',
    tune: (base, night) => tuneThemeLight(base, 'pleinair', night),
  },
}

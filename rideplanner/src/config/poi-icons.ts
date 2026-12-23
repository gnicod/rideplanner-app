import { Binoculars, Coffee, Croissant, Cross, Droplet, Flag, MapPin, Mountain, Sandwich, Toilet, TriangleAlert, Users, Wrench, type LucideIcon } from 'lucide-react'
import type { POICategoryKey } from '../types'

/**
 * Lucide glyph per place and note category. Drawn white (light theme, map pins) or ink
 * (dark theme) inside a tile of the category colour, see ui/CategoryIcon and config/palette
 */
export const POI_ICONS: Record<POICategoryKey, LucideIcon> = {
  water: Droplet,
  food: Croissant,
  rest: Coffee,
  bicycle: Wrench,
  mountain: Mountain,
  viewpoint: Binoculars,
  danger: TriangleAlert,
  firstaid: Cross,
  sprint: Flag,
  feed: Sandwich,
  meeting: Users,
  generic: MapPin,
  toilets: Toilet,
}

/** Tile colour per category: the POI and route-note tokens in index.css */
export const CATEGORY_TILE: Record<POICategoryKey, string> = {
  water: 'bg-water',
  food: 'bg-food',
  rest: 'bg-rest',
  bicycle: 'bg-bicycle',
  mountain: 'bg-mountain',
  viewpoint: 'bg-viewpoint',
  danger: 'bg-note-danger',
  firstaid: 'bg-firstaid',
  sprint: 'bg-note-sprint',
  feed: 'bg-note-feed',
  meeting: 'bg-note-meeting',
  generic: 'bg-generic',
  toilets: 'bg-toilets',
}

/** Text colour per category, for a glyph or a label drawn without a tile */
export const CATEGORY_TEXT: Record<POICategoryKey, string> = {
  water: 'text-water',
  food: 'text-food',
  rest: 'text-rest',
  bicycle: 'text-bicycle',
  mountain: 'text-mountain',
  viewpoint: 'text-viewpoint',
  danger: 'text-note-danger',
  firstaid: 'text-firstaid',
  sprint: 'text-note-sprint',
  feed: 'text-note-feed',
  meeting: 'text-note-meeting',
  generic: 'text-generic',
  toilets: 'text-toilets',
}

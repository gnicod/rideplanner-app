// The four leader's jerseys of a stage race (lib/race/stage.ts standings); in the world engine since E8d (its riders wear them)

import type { Jersey } from '@terrae/engine/contracts'
export type { Jersey } from '@terrae/engine/contracts'

export const JERSEYS: Jersey[] = ['yellow', 'green', 'polka', 'white']

/** Jersey colours for a one-colour kit (the instanced riders): the polka dot reads as its red dots */
export const JERSEY_COLOURS: Record<Jersey, string> = { yellow: '#f6d32d', green: '#2fa84f', polka: '#e23a4e', white: '#f4f4f4' }

export const RAINBOW = ['#0076ce', '#ed2637', '#16171b', '#ffd000', '#00a651'] as const
// Classification keys are stable across save files and score calculations.
// The race supplies the colours, including the two different mountain kits.
export type JerseyPalette = 'tour' | 'giro'
const GIRO_COLOURS: Record<Jersey, string> = { yellow: '#ff95bf', green: '#b52480', polka: '#1781da', white: '#f4f4f4' }
export function jerseyColours(palette?: JerseyPalette) {
  return palette === 'giro' ? GIRO_COLOURS : JERSEY_COLOURS
}
export function jerseyPalette(routeId?: string): JerseyPalette {
  return routeId?.startsWith('tour-giro-2027-') ? 'giro' : 'tour'
}
export interface WorldKitProps {
  jerseyPalette?: JerseyPalette
  userWorldKit?: ChampionKit
  nationalColour?: string
  worldsStartM?: number
  championshipNation?: Nation
}

// A jersey base and three horizontal bands in riding order.
export const NATIONAL_KITS = {
  FR: ['#ffffff','#1546aa','#ffffff','#e32b38'],
  IT: ['#ffffff','#009653','#ffffff','#e32b38'],
  ES: ['#d81731','#d81731','#ffcf14','#d81731'],
  BE: ['#ffd623','#18181b','#ffd623','#eb2630'],
  NL: ['#ffffff','#c52139','#ffffff','#194699'],
  DE: ['#ffffff','#141414','#e7232b','#ffd400'],
  GB: ['#ffffff','#dd2336','#ffffff','#163888'],
  CH: ['#da1424','#da1424','#ffffff','#da1424'],
  CO: ['#ffda14','#ffda14','#113da0','#d62134'],
  DK: ['#bc1932','#bc1932','#ffffff','#bc1932'],
  NO: ['#c81938','#ffffff','#143472','#ffffff'],
} as const
export type Nation = keyof typeof NATIONAL_KITS
export type ChampionKit = 'rainbow' | 'cuffs' | `national-${Nation}` | `cuffs-${Nation}`

export function kitNation(kit?: ChampionKit) {
  return kit?.includes('-') ? kit.slice(-2) as Nation : undefined
}

export function championBase(kit?: ChampionKit) {
  const nation = kitNation(kit)
  if (kit === 'rainbow') return '#ffffff'
  if (kit?.startsWith('national-') && nation) return NATIONAL_KITS[nation][0]
}

export function bandColours(kit?: ChampionKit): readonly string[] {
  const nation = kitNation(kit)
  return nation ? NATIONAL_KITS[nation].slice(1) : RAINBOW
}

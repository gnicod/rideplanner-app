// The four leader's jerseys of a stage race (lib/race/stage.ts standings); in the world engine since E8d (its riders wear them)

import type { Jersey } from '@terrae/engine/contracts'
export type { Jersey } from '@terrae/engine/contracts'

export const JERSEYS: Jersey[] = ['yellow', 'green', 'polka', 'white']

/** Jersey colours for a one-colour kit (the instanced riders): the polka dot reads as its red dots */
export const JERSEY_COLOURS: Record<Jersey, string> = { yellow: '#f6d32d', green: '#2fa84f', polka: '#e23a4e', white: '#f4f4f4' }

export const RAINBOW = ['#0076ce', '#ed2637', '#16171b', '#ffd000', '#00a651'] as const
export interface WorldKitProps {
  userWorldKit?: 'rainbow' | 'cuffs'
  nationalColour?: string
  worldsStartM?: number
}

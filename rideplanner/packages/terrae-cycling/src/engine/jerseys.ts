// The four leader's jerseys of a stage race (lib/race/stage.ts standings); in the world engine since E8d (its riders wear them)

import type { Jersey } from '@terrae/engine/contracts'
export type { Jersey } from '@terrae/engine/contracts'

export const JERSEYS: Jersey[] = ['yellow', 'green', 'polka', 'white']

/** Jersey colours for a one-colour kit (the instanced riders): the polka dot reads as its red dots */
export const JERSEY_COLOURS: Record<Jersey, string> = { yellow: '#f6d32d', green: '#2fa84f', polka: '#e23a4e', white: '#f4f4f4' }

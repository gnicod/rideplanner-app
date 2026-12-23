/** Phone portrait, landscape phone or tablet, TV or laptop (1024 x 600 and up) */
export type HudLayout = 'portrait' | 'landscape' | 'tv'

/** Figure size by layout: the key numbers stay readable at arm's length, never a slab */
export const KEY_SIZE: Record<HudLayout, string> = {
  portrait: '[font-size:min(7vw,28px)]',
  landscape: 'text-[26px]',
  tv: 'text-[34px]',
}

export const UNIT = 'text-[0.45em] ml-1 font-semibold text-white/70'
export const SEC_UNIT = 'text-[0.85em] ml-0.5 text-white/70'

/** A 48 px button of the strip (pause, Controls) */
export const STRIP_BTN = 'w-12 h-12 shrink-0 grid place-items-center rounded-lg hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white'

/**
 * The broadcast HUD's surface: a near-opaque ink with a hairline ring, no blur (a blur over the
 * WebGL canvas costs a phone frames). Rounding is the caller's: chips, cards and round buttons
 */
export const GLASS = 'bg-[rgba(14,17,23,0.84)] ring-1 ring-white/10 shadow-[0_4px_18px_rgba(0,0,0,0.35)] text-[#f6f7fa]'

/** A floating card of the HUD (town, notices, hints) */
export const HUD_CARD = `rounded-xl ${GLASS}`

/** A 44 px round button floating over the world (close, hide display) */
export const ROUND_BTN = `w-11 h-11 grid place-items-center rounded-full ${GLASS} hover:bg-[rgba(30,35,45,0.92)] focus-visible:outline-2 focus-visible:outline-white`

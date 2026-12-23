// Shared classes for the Ride app's screens (always dark: main.tsx sets html.dark, so the theme
// tokens give the dark palette). One button, card and heading style for Home, New race and the
// race page. The Ride accent is for actions and the selected state, never for figures.

import { FOCUS } from '../components/ui/styles'
export { BUTTON_PRIMARY, BUTTON_SECONDARY, CARD, HINT, PAGE_TITLE, SECTION_TITLE as H2, TAB_TITLE } from '../components/ui/styles'

/** A card that is a link or a button: list rows on Home and New race */
export const CARD_LINK = `flex min-h-14 items-center gap-3 rounded-card border border-border bg-bg-card px-4 py-3 hover:border-border-strong hover:bg-bg-sunken ${FOCUS}`

/** An empty state: an invitation to act (design principle 29), dashed so it never reads as data */
export const EMPTY = 'flex items-start gap-3 rounded-card border border-dashed border-border-strong p-4'

/** A group title inside a screen (New race: Race, Stages, Field) */
export const H3 = 'font-display text-[19px] font-semibold leading-tight'

/** A small sentence-case label over a figure or a field (never uppercase tracked) */
export const LABEL = 'text-[12px] font-medium text-text-muted'

/** The back link at the top of a screen */
export const BACK = `-ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-[15px] font-semibold text-text-muted hover:text-text-main ${FOCUS}`

/** The page frame: phone first, centred on wider screens */
const FRAME = 'mx-auto w-full px-4 pt-[max(1.25rem,env(safe-area-inset-top))]'
export const PAGE = `${FRAME} max-w-xl`
export const TAB_PAGE = `mx-auto w-full max-w-[1200px] px-4 pt-[env(safe-area-inset-top)] pb-[calc(5.5rem_+_env(safe-area-inset-bottom))] sm:px-6 lg:pb-12`

/** A sticky footer holding the view's primary action, above the home indicator */
export const FOOTER = 'fixed inset-x-0 bottom-0 border-t border-border bg-bg-main/95 backdrop-blur px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)]'

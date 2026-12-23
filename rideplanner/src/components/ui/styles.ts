// Shared between Plan, Ride and Companion. Layout and navigation semantics stay with each view.
export const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
export const BUTTON_PRIMARY = `inline-flex min-h-11 items-center justify-center gap-2 rounded-control bg-accent px-5 text-[15px] font-semibold text-accent-foreground hover:bg-accent-hover disabled:opacity-50 ${FOCUS}`
export const TAB_TITLE = 'font-display text-[26px] font-semibold leading-tight'
export const PAGE_TITLE = `${TAB_TITLE} lg:text-[34px] lg:tracking-tight`
export const NAV_STATE = 'text-text-muted hover:text-text-main focus-visible:outline-2 focus-visible:outline-accent aria-[current=page]:bg-bg-card aria-[current=page]:text-accent aria-[current=page]:shadow-sm'
export const RAIL_BUTTON = `w-16 min-h-14 py-1.5 rounded-xl flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer font-semibold aria-expanded:bg-bg-card aria-expanded:text-accent aria-expanded:shadow-sm ${NAV_STATE}`

export const BUTTON_SECONDARY = `inline-flex min-h-11 items-center justify-center gap-2 rounded-control border border-border-strong bg-bg-card px-5 text-[15px] font-semibold text-text-main hover:bg-bg-sunken disabled:opacity-50 ${FOCUS}`
export const BUTTON_COMPACT = `inline-flex min-h-11 items-center justify-center gap-2 rounded-control border border-border-strong px-3 text-sm font-semibold hover:bg-bg-sunken disabled:opacity-50 ${FOCUS}`
export const FIELD = `block min-h-11 w-full min-w-0 rounded-control border border-border-strong bg-bg-main px-3 text-base text-text-main ${FOCUS}`
export const CARD = 'rounded-card border border-border bg-bg-card'
export const SECTION_TITLE = 'font-display text-[22px] font-semibold leading-tight'
export const HINT = 'mt-0.5 text-sm text-text-muted'
export const SEGMENT_TRACK = 'gap-1 rounded-control bg-bg-sunken p-1'
export const SEGMENT = `min-h-11 rounded-lg font-semibold text-text-muted hover:text-text-main aria-pressed:bg-bg-card aria-pressed:text-accent aria-[current=page]:bg-bg-card aria-[current=page]:text-accent ${FOCUS}`

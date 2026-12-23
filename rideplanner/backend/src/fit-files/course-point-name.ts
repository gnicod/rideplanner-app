import type { POI, POICategoryKey } from '../shared/types'

/**
 * The course_point name is written as a fixed string[16] field: 15 UTF-8 bytes plus
 * the null terminator. Garmin Edge units also cut names at 15 characters on screen.
 */
export const FIT_NAME_FIELD_BYTES = 16
export const FIT_NAME_MAX_BYTES = FIT_NAME_FIELD_BYTES - 1

/**
 * Short tags put in front of the note text. The FIT type already sets the icon on the
 * device, so the tag is kept as short as possible to leave room for the note itself.
 */
export const NOTE_TAGS: Partial<Record<POICategoryKey, string>> = {
  danger: '!',
  feed: 'Feed',
  sprint: 'Sprint',
  meeting: 'Meet',
}

/** Collapse whitespace and drop control characters */
function clean(s: string): string {
  let out = ''
  for (const ch of s) {
    const code = ch.codePointAt(0) ?? 0
    out += code < 0x20 || code === 0x7f ? ' ' : ch
  }
  return out.replace(/\s+/g, ' ').trim()
}

/**
 * Cut a string to at most maxBytes UTF-8 bytes without splitting a character.
 * Iterates by code point so emoji and accented letters are never cut in half.
 */
export function truncateUtf8(s: string, maxBytes: number): string {
  const encoder = new TextEncoder()
  let out = ''
  let used = 0
  for (const ch of s) {
    const n = encoder.encode(ch).length
    if (used + n > maxBytes) break
    out += ch
    used += n
  }
  return out
}

/**
 * Fit text to the byte budget. When it has to cut, it prefers a word boundary as long
 * as that keeps at least 60% of the budget, so "Narrow bridge then gravel" becomes
 * "Narrow bridge" rather than "Narrow bridge t".
 */
export function fitText(s: string, maxBytes = FIT_NAME_MAX_BYTES): string {
  const text = clean(s)
  if (new TextEncoder().encode(text).length <= maxBytes) return text
  const cut = truncateUtf8(text, maxBytes)
  const nextChar = text.charAt(cut.length)
  if (nextChar === ' ') return cut.trimEnd()
  const lastSpace = cut.lastIndexOf(' ')
  const minKeep = Math.ceil(maxBytes * 0.6)
  if (lastSpace > 0 && new TextEncoder().encode(cut.slice(0, lastSpace)).length >= minKeep) {
    return cut.slice(0, lastSpace).trimEnd()
  }
  return cut.trimEnd()
}

/**
 * Course point name shown on the Garmin: the type tag plus the note, truncated to
 * the FIT field. POIs without a note keep their own name.
 */
export function coursePointName(poi: Pick<POI, 'name' | 'category' | 'note'>): string {
  const note = poi.note ? clean(poi.note) : ''
  if (!note) return fitText(poi.name || 'POI') || 'POI'
  const tag = NOTE_TAGS[poi.category]
  if (!tag) return fitText(note)
  const budget = FIT_NAME_MAX_BYTES - new TextEncoder().encode(tag).length - 1
  return `${tag} ${fitText(note, budget)}`
}

/** Encode a name into the fixed-size, null-terminated FIT string field */
export function encodeFitString(s: string, fieldBytes = FIT_NAME_FIELD_BYTES): Uint8Array {
  const b = new Uint8Array(fieldBytes)
  b.set(new TextEncoder().encode(truncateUtf8(s, fieldBytes - 1)))
  return b
}

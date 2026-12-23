// Saved routes whose D+ dropped with the 5 m dead band (30 Sep 2026): the first open on this
// device shows the new figure with the old one struck through, once. The route list says
// "D+ updated" until then. Device only: nothing is written to the server

const KEY = 'rideplanner:gain-method-seen:v1'
/** Route ids kept (oldest dropped first): plenty for one rider's routes */
const MAX_IDS = 500

function readSeen(): string[] {
  try {
    const raw = localStorage.getItem(KEY)
    const list = raw ? JSON.parse(raw) : []
    return Array.isArray(list) ? list.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

/** The struck-through figure was already shown for this route on this device */
export function gainChangeSeen(routeId: string): boolean {
  return readSeen().includes(routeId)
}

/**
 * The old D+ to strike through on this open, or null: only when the server sent one (the
 * stored figure was higher) and this device hasn't shown it yet. Marks it shown
 */
export function takeGainChange(routeId: string | null | undefined, previous: number | null | undefined): number | null {
  if (!routeId || typeof previous !== 'number' || !(previous > 0)) return null
  const seen = readSeen()
  if (seen.includes(routeId)) return null
  try {
    localStorage.setItem(KEY, JSON.stringify([...seen, routeId].slice(-MAX_IDS)))
  } catch {
    // Private mode or full storage: it shows again next time, which is harmless
  }
  return previous
}

import { currentOwner, DEVICE } from '../lib/access'
// Aggregate counters for authenticated sessions only.
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/v1'

export type RaceEventName = 'race_check' | 'race_to_plan' | 'race_fit' | 'race_fly'

export function countRace(event: RaceEventName, slug: string): void {
  if (currentOwner() === DEVICE) return
  try {
    void fetch(`${API_URL}/check-events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, slug }),
      // A FIT download or a navigation right after must not cancel it
      keepalive: true,
      credentials: 'omit',
    }).catch(() => { /* a counter, never an error for the rider */ })
  } catch {
    // No fetch (old browser): nothing to count
  }
}

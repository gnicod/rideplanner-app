import { currentOwner, DEVICE } from '../lib/access'
// Route Check counters for authenticated sessions only.
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/v1'

/** The backend twin is backend/src/check-events/dto/check-event.dto.ts */
/** check_sample: a check of our bundled sample (lib/check-sample), counted apart from the funnel */
export type CheckEventName = 'check_started' | 'check_fit' | 'check_shared' | 'check_opened' | 'check_to_plan' | 'check_sample'

export function countCheck(event: CheckEventName): void {
  if (currentOwner() === DEVICE) return
  try {
    void fetch(`${API_URL}/check-events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event }),
      // A FIT download or a navigation right after must not cancel it
      keepalive: true,
      credentials: 'omit',
    }).catch(() => { /* a counter, never an error for the rider */ })
  } catch {
    // No fetch (old browser): nothing to count
  }
}

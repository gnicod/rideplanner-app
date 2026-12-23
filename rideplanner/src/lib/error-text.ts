import { ApiError } from '../services/api-client'

/**
 * The part of an error worth showing a rider, or null. Server and network failures carry
 * "API Error: 502 - {…}" or "Failed to fetch": the toast keeps its own plain sentence then.
 * A file the app could not read keeps its reason ("Invalid FIT header")
 */
export function riderErrorDetail(err: unknown): string | null {
  if (err instanceof ApiError || err instanceof TypeError) return null
  const message = err instanceof Error ? err.message : typeof err === 'string' ? err : ''
  if (!message || /^API Error\b/i.test(message) || /failed to fetch|network/i.test(message)) return null
  return message
}

/** "Failed to load route", or "Error parsing FIT file: Invalid header" when the reason helps */
export function withRiderDetail(base: string, err: unknown): string {
  const detail = riderErrorDetail(err)
  return detail ? `${base}: ${detail}` : base
}

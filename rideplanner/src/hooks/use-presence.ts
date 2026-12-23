import { useEffect, useRef } from 'react'
import { useAuth0 } from '@auth0/auth0-react'
import { apiClient } from '../services/api-client'
import {
  geohash4,
  getPresenceDetail,
  presenceDevice,
  presenceOptedOut,
  presenceSid,
  presenceSlug,
  subscribePresenceDetail,
  type PresenceApp,
} from '../lib/presence'

export interface PresenceInput {
  app: PresenceApp
  screen: string
  mode?: string
  tier?: string
  lat?: number
  lng?: number
  /** Read at each beat (the map centre): a moving map costs nothing between beats */
  position?: () => { lat: number; lng: number } | null
}

const BEAT_MS = 30_000
const CHANGE_DEBOUNCE_MS = 2_000
/** The backend keeps one beat per tab per 5 s: a change sooner waits for the gap */
const MIN_GAP_MS = 5_000

/**
 * One beat on mount, after a change of screen, mode or tier (2 s debounce, and when the 3D world
 * sets its detail), and every 30 s while the tab is visible. No state, no render, no toast:
 * presence never disturbs the rider. Off when the browser sends Do Not Track
 */
export function usePresence(input: PresenceInput): void {
  const { getAccessTokenSilently, isAuthenticated } = useAuth0()
  const inputRef = useRef(input)
  const tokenRef = useRef(getAccessTokenSilently)
  const lastRef = useRef(0)
  const timerRef = useRef<number | undefined>(undefined)
  const sendRef = useRef<() => void>(() => {})

  useEffect(() => {
    inputRef.current = input
    tokenRef.current = getAccessTokenSilently
  })

  useEffect(() => {
    if (!isAuthenticated || presenceOptedOut()) return
    const send = async () => {
      if (document.visibilityState !== 'visible') return
      const wait = lastRef.current + MIN_GAP_MS - Date.now()
      if (wait > 0) {
        window.clearTimeout(timerRef.current)
        timerRef.current = window.setTimeout(() => void send(), wait)
        return
      }
      lastRef.current = Date.now()
      const i = inputRef.current
      const d = getPresenceDetail()
      const pos = d?.lat != null && d.lng != null ? { lat: d.lat, lng: d.lng } : i.lat != null && i.lng != null ? { lat: i.lat, lng: i.lng } : safe(i.position)
      const body: Record<string, string> = { sid: presenceSid(), app: i.app, screen: presenceSlug(d?.screen ?? i.screen) ?? 'unknown', device: presenceDevice() }
      const mode = presenceSlug(d?.mode ?? i.mode)
      if (mode) body.mode = mode
      const tier = d?.tier ?? i.tier
      if (tier) body.tier = tier
      const hash = pos ? geohash4(pos.lat, pos.lng) : undefined
      if (hash) body.geohash = hash
      // A cached token only: never a network call to Auth0, never a wait, never a toast
      let token: string | null = null
      try {
        token = (await tokenRef.current({ cacheMode: 'cache-only' })) || null
      } catch {
        token = null
      }
      if (token) apiClient.sendPresence(body, token)
    }
    sendRef.current = () => void send()
    void send()
    const beat = window.setInterval(() => void send(), BEAT_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void send()
    }
    document.addEventListener('visibilitychange', onVisible)
    const unsubscribe = subscribePresenceDetail(() => {
      window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => void send(), CHANGE_DEBOUNCE_MS)
    })
    return () => {
      window.clearInterval(beat)
      window.clearTimeout(timerRef.current)
      document.removeEventListener('visibilitychange', onVisible)
      unsubscribe()
      sendRef.current = () => {}
    }
  }, [isAuthenticated])

  // A new screen, mode or tier: one beat 2 s later (the mount beat covers the first values)
  const firstRef = useRef(true)
  useEffect(() => {
    if (firstRef.current) {
      firstRef.current = false
      return
    }
    window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => sendRef.current(), CHANGE_DEBOUNCE_MS)
  }, [input.screen, input.mode, input.tier])
}

function safe(position: PresenceInput['position']): { lat: number; lng: number } | null {
  try {
    return position?.() ?? null
  } catch {
    return null
  }
}

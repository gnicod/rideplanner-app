import { useEffect } from 'react'
import { useAuth } from './use-auth'
import { apiClient } from '../services/api-client'
import { useRouteStore } from '../store/route-store'

/**
 * The account's rider profile (FTP and weight, set in the Ride app's Garage) for the planner's
 * ride times: read once after the login. Without one (or logged out) the default rider stays
 */
export function useAccountProfile(): void {
  const { isAuthenticated } = useAuth()
  useEffect(() => {
    if (!isAuthenticated || useRouteStore.getState().currentUser) return
    let live = true
    apiClient.getMe()
      .then((u) => { if (live) useRouteStore.getState().setCurrentUser(u) })
      .catch(() => {
        // The default rider stays: ride times still show, from the planner's default FTP
      })
    return () => { live = false }
  }, [isAuthenticated])
}

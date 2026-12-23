import { track } from '../lib/analytics'
import { useCallback } from 'react'
import { useAuth0 } from '@auth0/auth0-react'
import { useRouteStore } from '../store/route-store'
import { flushPlanDraft, logoutPlanDraft } from './use-plan-draft'
import { parkCheckBeforeLogin } from './use-check-file'
import { setLoginResume, type LoginResume } from '../lib/login-resume'
import i18n from '../i18n'
import { onRideApp, rideAppReturnState } from '../lib/ride-app'

export function useAuth() {
  const {
    isAuthenticated,
    isLoading,
    user,
    loginWithRedirect,
    logout,
    getAccessTokenSilently,
  } = useAuth0()

  // Single entry point for every Auth0 redirect: write the plan draft now (not in
  // 500 ms) so it survives the round-trip (restored by usePlanDraft)
  const login = useCallback(() => {
    // RidePlanner Ride (/ride/): back to the ride app page after the login. No plan draft
    // there: the route on screen is a saved route, not the planner's plan
    track('login_start')
    if (onRideApp()) {
      loginWithRedirect({ appState: rideAppReturnState() })
      return
    }
    flushPlanDraft()
    // A checked file on screen comes back after the login too (it is never stored server side)
    parkCheckBeforeLogin()
    loginWithRedirect()
  }, [loginWithRedirect])

  // Log in to do something (Save): the app reopens it once the plan is back after the redirect
  const loginTo = useCallback((resume: LoginResume) => {
    setLoginResume(resume)
    login()
  }, [login])

  // The plan draft doesn't outlive the session on this device (shared computers): the
  // page after the logout offers it back once (usePlanDraft)
  const logoutUser = () => {
    logoutPlanDraft(!onRideApp())
    logout({ logoutParams: { returnTo: window.location.origin } })
  }

  const getToken = useCallback(async () => {
    if (!isAuthenticated) return null
    try {
      return (await getAccessTokenSilently()) ?? null
    } catch (error: unknown) {
      const code = (error as { error?: string } | null)?.error
      const needsLogin = code === 'login_required' || code === 'consent_required'
      if (needsLogin && isAuthenticated) {
        // Was logged in, session lapsed: offer a login instead of yanking the page
        useRouteStore.getState().addToast(i18n.t('auth.sessionExpired'), 'info', {
          label: i18n.t('auth.login'),
          onClick: login,
        })
      } else if (!needsLogin) {
        console.error('Error getting token:', error)
      }
      return null
    }
  }, [isAuthenticated, getAccessTokenSilently, login])

  return {
    isAuthenticated,
    isLoading,
    user,
    login,
    loginTo,
    logout: logoutUser,
    getToken,
  }
}

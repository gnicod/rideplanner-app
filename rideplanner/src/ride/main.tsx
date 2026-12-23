import '../i18n'
import * as Sentry from '@sentry/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { AccessProvider } from '../AccessProvider'
import '../index.css'
import { RideApp } from './RideApp'
import { watchRideUpdates } from './ride-updates'
import { listenForInstall } from '../store/install-store'
import { captureStravaCallback } from '../lib/indoor/strava'
import { captureIntervalsCallback } from '../lib/indoor/intervals'

const oauthReturn = location.pathname.endsWith('-callback')
captureStravaCallback()
captureIntervalsCallback()
listenForInstall()

// RidePlanner Ride (/ride/): the indoor and racing app. Same origin, same Auth0 session and API
// as the planner; its own page, manifest and service worker (public/ride)

if (import.meta.env.PROD) watchRideUpdates(oauthReturn)

// The ride app is dark, like the 3D world it opens
document.documentElement.classList.add('dark')

const domain = import.meta.env.VITE_AUTH0_DOMAIN
const clientId = import.meta.env.VITE_AUTH0_CLIENT_ID
const audience = import.meta.env.VITE_AUTH0_AUDIENCE

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Sentry.ErrorBoundary fallback={<p>Something went wrong.</p>}>
      {/* Configured as in src/main.tsx: the login comes back through the planner's callback
          (the origin), which forwards to the ride app page (lib/ride-app) */}
      <AccessProvider
        domain={domain || 'placeholder.auth0.com'}
        clientId={clientId || 'placeholder-client-id'}
        authorizationParams={{
          redirect_uri: window.location.origin,
          audience: audience,
        }}
        cacheLocation="localstorage"
        useRefreshTokens={true}
        useRefreshTokensFallback={true}
      >
        <RideApp />
      </AccessProvider>
    </Sentry.ErrorBoundary>
  </StrictMode>,
)

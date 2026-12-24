import './i18n'
import { plannerTheme } from './hooks/use-theme'
import * as Sentry from '@sentry/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { AccessProvider } from './AccessProvider'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import { App } from './App.tsx'
import { isRideAppReturn } from './lib/ride-app'
import { listenForInstall } from './store/install-store'

listenForInstall()

// Auto-update: when a new service worker is available, reload the page
registerSW({
  onRegisteredSW(_swUrl, r) {
    // Check for updates every 60 minutes
    if (r) {
      setInterval(() => r.update(), 60 * 60 * 1000)
    }
  },
  onOfflineReady() {
    console.log('App ready to work offline')
  },
})

document.documentElement.dataset.planner = ''
if (plannerTheme() === 'dark') {
  document.documentElement.classList.add('dark')
}

const domain = import.meta.env.VITE_AUTH0_DOMAIN
const clientId = import.meta.env.VITE_AUTH0_CLIENT_ID
const audience = import.meta.env.VITE_AUTH0_AUDIENCE

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Sentry.ErrorBoundary fallback={<p>Something went wrong.</p>}>
      <AccessProvider
        sourceInSidebar
        domain={domain || 'placeholder.auth0.com'}
        clientId={clientId || 'placeholder-client-id'}
        authorizationParams={{
          redirect_uri: window.location.origin,
          audience: audience,
        }}
        // A login started in RidePlanner Ride (/ride/) comes back here, the one callback URL
        // Auth0 knows: send it on. Anything else does what the SDK does by default
        onRedirectCallback={(appState) => {
          const to = appState?.returnTo
          if (to === '/companion/' || isRideAppReturn(to)) window.location.replace(to)
          else window.history.replaceState({}, document.title, to || window.location.pathname)
        }}
        cacheLocation="localstorage"
        useRefreshTokens={true}
        useRefreshTokensFallback={true}
      >
        <App />
      </AccessProvider>
    </Sentry.ErrorBoundary>
  </StrictMode>,
)

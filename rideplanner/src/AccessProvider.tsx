import { reportPage } from './lib/analytics'
import { Auth0Context, Auth0Provider, initialContext, useAuth0 } from '@auth0/auth0-react'
import { useLayoutEffect, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react'
import { accountsEnabled, currentOwner, DEVICE, guardRequests, sessionOwner, setOwner, subscribeOwner } from './lib/access'

const local = {
  ...initialContext,
  isLoading: false,
  loginWithRedirect: async () => { window.alert('Accounts are disabled in this installation.') },
}

function Session({ children, sourceInSidebar }: { children: ReactNode; sourceInSidebar: boolean }) {
  const { isLoading, isAuthenticated, user, getAccessTokenSilently } = useAuth0()
  const subject = isAuthenticated ? user?.sub : undefined
  const ready = useSyncExternalStore(subscribeOwner, sessionOwner, sessionOwner)
  useLayoutEffect(() => {
    if (isLoading) return
    setOwner(subject)
    if (subject && import.meta.env.VITE_SENTRY_DSN) {
      void import('@sentry/react').then(sentry => {
        if (currentOwner() !== subject || sentry.getClient()) return
        sentry.init({
          dsn: import.meta.env.VITE_SENTRY_DSN,
          environment: import.meta.env.MODE,
          tracesSampleRate: 0.2,
          beforeSend: event => currentOwner() === DEVICE ? null : event,
          beforeSendTransaction: event => currentOwner() === DEVICE ? null : event,
        })
      })
    }
    const restore = guardRequests(getAccessTokenSilently)
    reportPage()
    return restore
  }, [isLoading, subject, getAccessTokenSilently])
  if (isLoading || ready !== (subject ?? DEVICE)) return <div className="app-loading" role="status" aria-label="Loading" />
  return <>
    {children}
    {!sourceInSidebar && import.meta.env.VITE_SOURCE_URL && <a className="fixed bottom-1 left-1 z-50 rounded bg-bg-main px-2 py-1 text-xs underline"
      href={import.meta.env.VITE_SOURCE_URL} target="_blank" rel="noopener noreferrer">Source code</a>}
  </>
}

export function AccessProvider({ children, sourceInSidebar = false, ...props }: ComponentProps<typeof Auth0Provider> & { sourceInSidebar?: boolean }) {
  const session = <Session sourceInSidebar={sourceInSidebar}>{children}</Session>
  return accountsEnabled ? <Auth0Provider {...props}>{session}</Auth0Provider>
    : <Auth0Context.Provider value={local}>{session}</Auth0Context.Provider>
}

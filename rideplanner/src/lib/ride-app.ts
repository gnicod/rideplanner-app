// RidePlanner Ride lives at /ride/ on the planner's origin (ride-app-plan.md). Its Auth0 login
// comes back through the planner's callback (the one URL Auth0 knows: the origin), which sends
// the rider on to the ride app page they left.

export const RIDE_APP_PATH = '/ride/'

/** This page is the ride app */
export function onRideApp(): boolean {
  return typeof window !== 'undefined' && window.location.pathname.startsWith(RIDE_APP_PATH)
}

/** Auth0 appState for a login started in the ride app: come back to this exact page */
export function rideAppReturnState(): { returnTo: string } {
  return { returnTo: window.location.pathname + window.location.search + window.location.hash }
}

/** A returnTo from the login callback that belongs to the ride app (a same-origin path, never a URL) */
export function isRideAppReturn(returnTo: unknown): returnTo is string {
  return typeof returnTo === 'string' && returnTo.startsWith(RIDE_APP_PATH)
}

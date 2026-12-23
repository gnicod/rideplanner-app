export const STRAVA_CONFIG = 'STRAVA_CONFIG'

export interface StravaConfig {
  enabled: boolean
  disabledReason: string
  clientId: string
  clientSecret: string
  redirectUri: string
  tokenKey: Buffer
}

export function stravaConfig(env: NodeJS.ProcessEnv = process.env): StravaConfig {
  const clientId = env.STRAVA_CLIENT_ID?.trim() ?? ''
  const clientSecret = env.STRAVA_CLIENT_SECRET?.trim() ?? ''
  const redirectUri = env.STRAVA_REDIRECT_URI?.trim() ?? ''
  let tokenKey = Buffer.alloc(0)
  try {
    tokenKey = Buffer.from(env.STRAVA_TOKEN_KEY?.trim() ?? '', 'base64')
  } catch {
    tokenKey = Buffer.alloc(0)
  }
  const off = (reason: string): StravaConfig => ({
    enabled: false,
    disabledReason: reason,
    clientId,
    clientSecret,
    redirectUri,
    tokenKey,
  })
  if (env.STRAVA_ENABLED?.trim().toLowerCase() !== 'true') return off('STRAVA_ENABLED is not true')
  if (!clientId || !clientSecret) return off('STRAVA_CLIENT_ID or STRAVA_CLIENT_SECRET missing')
  const allowed = (env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .some(
      (origin) =>
        /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1):)/.test(origin.trim()) &&
        redirectUri === origin.trim() + '/ride/strava-callback',
    )
  if (!allowed) return off('Invalid Ride callback')
  if (tokenKey.length !== 32) return off('STRAVA_TOKEN_KEY must be 32 bytes, base64')
  return { enabled: true, disabledReason: '', clientId, clientSecret, redirectUri, tokenKey }
}

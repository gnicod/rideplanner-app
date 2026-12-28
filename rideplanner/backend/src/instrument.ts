import * as Sentry from '@sentry/nestjs'
import { nodeProfilingIntegration } from '@sentry/profiling-node'

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV || 'production',
  beforeSend(event) {
    if (event.request?.url?.match(/\/(strava\/|mcp)/)) return null
    if (event.request?.url?.includes('/intervals/')) delete event.request.data
    return event
  },
  beforeSendTransaction(event) {
    return event.request?.url?.match(/\/(strava\/|mcp)/) ? null : event
  },
  integrations: [nodeProfilingIntegration()],
  tracesSampleRate: 0.2,
  profilesSampleRate: 0.2,
})

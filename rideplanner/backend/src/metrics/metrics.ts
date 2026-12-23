import type { NextFunction, Request, Response } from 'express'
import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client'

/**
 * Prometheus metrics of the backend, scraped at GET /v1/metrics every 15 s (Grafana boards expect
 * these exact names). One registry per process: counters are per pod, Prometheus sums them.
 * The DB totals and the live presence gauges are read from shared stores on each scrape, so they
 * are the same on every pod: aggregate them with max(), not sum(), once there is more than one.
 * No user id, email or name ever goes in a label.
 */
export const registry = new Registry()

// heap = nodejs_nodejs_heap_size_used_bytes, cpu = nodejs_process_cpu_seconds_total
collectDefaultMetrics({ register: registry, prefix: 'nodejs_' })

const counter = (name: string, help: string, labelNames: string[] = []) =>
  new Counter({ name, help, labelNames, registers: [registry] })
const gauge = (name: string, help: string, labelNames: string[] = []) =>
  new Gauge({ name, help, labelNames, registers: [registry] })

export const METRICS = {
  httpRequests: counter('http_requests_total', 'HTTP requests by route template', ['method', 'route', 'status_code']),
  httpDuration: new Histogram({
    name: 'http_request_duration_seconds',
    help: 'HTTP request duration by route template',
    labelNames: ['method', 'route', 'status_code'],
    // Routing and POI searches can take tens of seconds
    buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60],
    registers: [registry],
  }),

  usersCreated: counter('fitplanner_users_created_total', 'Accounts created (first login)'),
  routesCreated: counter('fitplanner_routes_created_total', 'Routes saved (new rows, uploads included)'),
  routesDeleted: counter('fitplanner_routes_deleted_total', 'Routes deleted'),
  routingRequests: counter('fitplanner_routing_requests_total', 'Route calculations asked', ['provider', 'profile']),
  poiSearches: counter('fitplanner_poi_searches_total', 'POI searches along a route'),
  fitUploaded: counter('fitplanner_fit_files_uploaded_total', 'FIT files uploaded as routes'),
  fitExported: counter('fitplanner_fit_files_exported_total', 'FIT files exported'),
  ridesSaved: counter('fitplanner_rides_saved_total', 'Indoor rides saved (new rows)'),
  racesSaved: counter('fitplanner_races_saved_total', 'Races created (new rows)', ['format']),
  sayTheRide: counter('fitplanner_say_the_ride_requests_total', 'Say the ride sentences submitted'),

  usersTotal: gauge('fitplanner_users_total', 'Accounts in the database'),
  routesTotal: gauge('fitplanner_routes_total', 'Routes in the database'),
  ridesTotal: gauge('fitplanner_rides_total', 'Indoor rides in the database'),
  racesTotal: gauge('fitplanner_races_total', 'Races in the database'),

  liveSessions: gauge('fitplanner_live_sessions', 'Open tabs seen in the last 90 s', [
    'app',
    'screen',
    'mode',
    'device',
    'signed_in',
  ]),
  liveTier: gauge('fitplanner_live_tier', 'Open Ride app tabs by 3D detail tier', ['app', 'tier']),
  liveGeo: gauge('fitplanner_live_geo', 'Open tabs per ~20 km cell (geohash 4)', ['app', 'geohash', 'lat', 'lon']),
  presenceBeats: counter('fitplanner_presence_beats_total', 'Presence beats accepted', ['app']),

  // World v2 baked cells (world-cells module): the bake times come from the world-bake worker
  // through a Redis list, the bytes are what sits on the disk cache
  worldCellsBake: new Histogram({
    name: 'world_cells_bake_seconds',
    help: 'Seconds to bake one world cell (solve + pack), reported by the world-bake worker',
    buckets: [0.5, 1, 2, 3, 5, 8, 13, 20, 40, 80],
    registers: [registry],
  }),
  worldCellsServed: counter('world_cells_served_total', 'Baked world cells asked for', ['result']),
  // Ride telemetry (RT1): what the phone reports while a rider rides
  rideTelemetryBatches: counter('ride_telemetry_batches_total', 'Ride telemetry batches stored', ['world']),
  rideTelemetryEvents: counter('ride_telemetry_events_total', 'Ride telemetry events received', ['type']),
  rideTelemetryFrameP95: gauge('ride_telemetry_last_frame_p95_ms', 'Frame p95 of the latest sample, ms', ['world']),
  worldCellsBytes: gauge('world_cells_bytes', 'Bytes of baked world cells on the disk cache'),
}

const SKIPPED = ['/v1/metrics', '/v1/health']

/** Express route template of a finished request, `unmatched` when no handler took it */
export function routeLabel(req: Pick<Request, 'baseUrl' | 'route'>): string {
  const path = (req.route as { path?: unknown } | undefined)?.path
  return typeof path === 'string' ? `${req.baseUrl || ''}${path}` : 'unmatched'
}

/** Counts and times every request by route template (never the raw URL), except the probes */
export function httpMetricsMiddleware(req: Request, res: Response, next: NextFunction) {
  const url = (req.originalUrl || req.url || '').split('?')[0]
  if (SKIPPED.some((p) => url === p || url.startsWith(`${p}/`))) return next()
  const end = METRICS.httpDuration.startTimer()
  res.once('finish', () => {
    const labels = { method: req.method, route: routeLabel(req), status_code: String(res.statusCode) }
    METRICS.httpRequests.inc(labels)
    end(labels)
  })
  next()
}

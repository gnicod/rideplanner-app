import { canSync } from '../lib/access'
import type { RatingEffort } from '../lib/race/rating'
import { ROUTE_REASON_HEADER, type RouteReason } from '../lib/route-reason'
import type { WorldBakePlan, WorldBakeStatus } from '@terrae/engine/stream'
import type { CheckSummary, Coordinate, RoutingProvider, RoutingProfile, POICategoryKey, POI, NoGoZone, RoadClassSegment, RoadStats, StageSplit, SurfaceSegment, SurfaceType } from '../types'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/v1'

/**
 * Non-2xx API response. `status` lets callers react to 401/429 without parsing the message;
 * `code` is the backend's machine-readable reason when it sends one (e.g. LINK_EXPIRED)
 */
export class ApiError extends Error {
  readonly status: number
  readonly code: string | null

  constructor(status: number, body: string) {
    super(`API Error: ${status} - ${body}`)
    this.name = 'ApiError'
    this.status = status
    this.code = parseErrorCode(body)
  }
}

function parseErrorCode(body: string): string | null {
  try {
    const code = (JSON.parse(body) as { code?: unknown }).code
    return typeof code === 'string' ? code : null
  } catch {
    return null
  }
}

/** A share link answered 410: the owner set an expiry and it has passed */
export const isLinkExpired = (err: unknown) => err instanceof ApiError && err.status === 410

/** One labelled share link of a route, as the owner sees it */
export interface ShareLink {
  id: string
  label: string
  token: string
  /** ISO date; null = never expires */
  expiresAt: string | null
  expired: boolean
  openCount: number
  lastOpenedAt: string | null
  createdAt: string
}

/** Read-only route as served to someone holding a share link (backend PublicRouteView) */
export interface SharedRouteView {
  id: string
  name: string
  description?: string
  coordinates: [number, number, number][]
  elevationData: Array<{ distance: number; elevation: number; lat: number; lng: number }>
  totalDistance: number
  elevationGain: number
  /** The stored D+ when it was higher than today's (saved before the 5 m dead band), else null */
  previousElevationGain?: number | null
  provider: RoutingProvider
  profile: RoutingProfile
  isPublic: boolean
  isOwner: boolean
  stages?: StageSplit[] | null
  /** A file's line: where its heights came from; null on a routed route (absent before R40) */
  elevationSource?: 'dem' | 'file' | null
  /** The Route Check it was saved from: the link opens with the Check card */
  checkSummary?: CheckSummary | null
  createdAt: string
  updatedAt: string
}

/** What a save sends about the heights of a file's line (lib/saved-route heightsToSave) */
export interface RouteHeightsFields {
  elevationSource: 'dem' | 'file' | null
  checkSummary: CheckSummary | null
}

/** `&preview=1` on a rider link: the owner looking at it, not counted as the rider's open */
export const SHARE_PREVIEW_PARAM = 'preview'

// The world bake's answers are the world engine's types since E8d (blob-bake.ts BakeClient)
export type { WorldBakePlan, WorldBakeStatus }

class ApiClient {
  private getToken: (() => Promise<string | null>) | null = null

  setTokenProvider(tokenProvider: () => Promise<string | null>) {
    this.getToken = tokenProvider
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {},
  ): Promise<T> {
    const token = this.getToken ? await this.getToken() : null

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> | undefined),
    }

    if (token) {
      headers['Authorization'] = `Bearer ${token}`
    }

    const response = await fetch(`${API_URL}${endpoint}`, {
      ...options,
      headers,
    })

    if (!response.ok) {
      throw new ApiError(response.status, await response.text())
    }

    // 204 (POI save, deletes) has no body: response.json() would reject a successful call
    if (response.status === 204) return undefined as T

    return response.json()
  }

  /**
   * Ride telemetry (RT1): one batch. Resolves the HTTP status, or null when nobody is logged in
   * (nothing is sent); rejects when the network is down. sendBeacon cannot carry the Bearer
   * header, so a page hide uses fetch with keepalive instead (64 KB at most)
   */
  async postRideTelemetry(body: unknown, keepalive = false): Promise<number | null> {
    const token = this.getToken ? await this.getToken() : null
    if (!token) return null
    const response = await fetch(`${API_URL}/ride-telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      keepalive,
    })
    return response.status
  }

  async syncRaceRating(owner: string, efforts: RatingEffort[]): Promise<RatingEffort[]> {
    const token = await this.getToken?.()
    if (!token || !canSync(owner)) return []
    const response = await fetch(API_URL + '/rides/race-rating', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ efforts }),
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) throw new ApiError(response.status, await response.text())
    return (await response.json()).efforts
  }

  // Auth endpoints
  async login() {
    return this.request('/auth/login', { method: 'POST' })
  }

  async getMe(): Promise<import('../store/route-store').User> {
    return this.request('/auth/me')
  }

  /** The rider profile (Ride app Garage): a field left out stays, null clears it */
  async updateProfile(data: { ftpW?: number | null; weightKg?: number | null }): Promise<import('../store/route-store').User> {
    return this.request('/auth/me', { method: 'PUT', body: JSON.stringify(data) })
  }

  // Routing endpoints
  async calculateRoute(
    waypoints: Coordinate[],
    provider: RoutingProvider,
    profile: RoutingProfile,
    sessionNoGoZones?: Array<{ coordinates: [number, number][] }>,
    signal?: AbortSignal,
    /** Why this call is made (lib/route-reason): logged by the backend, never part of the answer */
    reason?: RouteReason,
  ) {
    return this.request<{
      /** [lng, lat] alone when the elevation lookup failed (OSRM/Valhalla) */
      coordinates: ([number, number, number] | [number, number])[]
      elevationData: Array<{
        distance: number
        /** Null on every point when the server's elevation lookup failed: never a 0 m line */
        elevation: number | null
        lat: number
        lng: number
      }>
      totalDistance: number
      /** BRouter only; null for OSRM and Valhalla (absent from older backends) */
      roadStats?: RoadStats | null
      /** BRouter only, like roadStats */
      surface?: SurfaceSegment[] | null
      /** BRouter only: road-class stretches by distance (absent from older backends) */
      roadClasses?: RoadClassSegment[] | null
      /** BRouter only: which instance served it. Debug only (data-* and ?debug=1), never shown to riders */
      source?: 'self' | 'fallback'
    }>('/routing/calculate', {
      method: 'POST',
      // Only what the DTO accepts: the backend rejects unknown fields, and a waypoint can
      // carry app-only tags (a col's summit via has `col`)
      body: JSON.stringify({
        waypoints: waypoints.map(({ lat, lng }) => ({ lat, lng })),
        provider,
        profile,
        sessionNoGoZones,
      }),
      signal,
      ...(reason ? { headers: { [ROUTE_REASON_HEADER]: reason } } : {}),
    })
  }

  /** Surface at up to 500 points, read from our vector tiles (the fallback when BRouter gave none) */
  async querySurface(points: Coordinate[], signal?: AbortSignal) {
    return this.request<Array<{ lat: number; lng: number; surface: SurfaceType; info: string }>>('/surface/query', {
      method: 'POST',
      body: JSON.stringify({ points: points.map(({ lat, lng }) => ({ lat, lng })) }),
      signal,
    })
  }

  // No-go zones endpoints
  async listNoGoZones(profile?: string): Promise<NoGoZone[]> {
    const q = profile ? `?profile=${profile}` : ''
    return this.request<NoGoZone[]>(`/no-go-zones${q}`)
  }

  async createNoGoZone(data: { name?: string; profile: string; coordinates: [number, number][] }): Promise<NoGoZone> {
    return this.request<NoGoZone>('/no-go-zones', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async updateNoGoZone(id: string, data: { name?: string }): Promise<NoGoZone> {
    return this.request<NoGoZone>(`/no-go-zones/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    })
  }

  async deleteNoGoZone(id: string): Promise<void> {
    return this.request(`/no-go-zones/${id}`, { method: 'DELETE' })
  }

  // Routes endpoints
  async listRoutes(page = 1, limit = 20) {
    return this.request<any[]>(`/routes?page=${page}&limit=${limit}`)
  }

  async getRoute(id: string) {
    return this.request<any>(`/routes/${id}`)
  }

  async createRoute(data: {
    name: string
    description?: string
    coordinates: [number, number, number][]
    elevationData: any[]
    totalDistance: number
    provider: RoutingProvider
    profile: RoutingProfile
    isPublic?: boolean
    stages?: StageSplit[] | null
  } & Partial<RouteHeightsFields>) {
    return this.request('/routes', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async updateRoute(id: string, data: {
    name?: string
    description?: string
    isPublic?: boolean
    coordinates?: [number, number, number][]
    elevationData?: any[]
    totalDistance?: number
    provider?: RoutingProvider
    profile?: RoutingProfile
    stages?: StageSplit[] | null
  } & Partial<RouteHeightsFields>) {
    return this.request(`/routes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    })
  }

  async deleteRoute(id: string) {
    return this.request(`/routes/${id}`, { method: 'DELETE' })
  }

  async uploadFitFile(file: File, name?: string) {
    const token = this.getToken ? await this.getToken() : null
    const formData = new FormData()
    formData.append('file', file)
    if (name) formData.append('name', name)

    const headers: Record<string, string> = {}
    if (token) {
      headers['Authorization'] = `Bearer ${token}`
    }

    const response = await fetch(`${API_URL}/routes/upload`, {
      method: 'POST',
      headers,
      body: formData,
    })

    if (!response.ok) {
      throw new Error(`Upload failed: ${response.status}`)
    }

    return response.json()
  }

  async exportRoute(routeId: string, selectedPois: POI[] = []) {
    const token = this.getToken ? await this.getToken() : null

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    }
    if (token) {
      headers['Authorization'] = `Bearer ${token}`
    }

    const response = await fetch(`${API_URL}/routes/${routeId}/export`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ selectedPois }),
    })

    if (!response.ok) {
      throw new Error(`Export failed: ${response.status}`)
    }

    return response.blob()
  }

  async exportCurrentFit(
    coordinates: number[][],
    selectedPois: POI[] = [],
    name = 'Route',
    profile = 'cycling',
    // The D+ the app shows for this course: the FIT's total ascent then reads the same number
    totals?: { ascent: number },
  ): Promise<Blob> {
    if (coordinates.length < 2) throw new Error('At least two points required')
    const { FitWriter } = await import('../../backend/src/fit-files/fit-writer')
    return new Blob([new Uint8Array(new FitWriter().createFitFileWithCoursePoints(coordinates, selectedPois, name, profile, totals))], { type: 'application/octet-stream' })
  }

  async exportCurrentGpx(
    elevationData: { lat: number; lng: number; elevation: number; distance: number }[],
    name = 'Route',
    selectedPois: POI[] = [],
  ): Promise<Blob> {
    if (elevationData.length < 2) throw new Error('At least two points required')
    const { GpxWriter } = await import('../../backend/src/fit-files/gpx-writer')
    const { hasGainData } = await import('../lib/target-check')
    return new Blob([new GpxWriter().createGpx(elevationData, name, selectedPois, hasGainData(elevationData))], { type: 'application/gpx+xml' })
  }

  async listPublicRoutes(page = 1, limit = 20) {
    return this.request<any[]>(`/routes/public?page=${page}&limit=${limit}`)
  }

  /** `isOwner` is true only when the logged-in rider owns the route */
  async getPublicRoute(id: string) {
    return this.request<any>(`/routes/public/${id}`)
  }

  /** The route's share links that aren't revoked (expired ones flagged), owner only */
  async listShareLinks(routeId: string): Promise<ShareLink[]> {
    return this.request<ShareLink[]>(`/routes/${routeId}/share-links`)
  }

  /** A new labelled link; `expiresAt` ISO or null for no expiry */
  async createShareLink(routeId: string, data: { label: string; expiresAt?: string | null }): Promise<ShareLink> {
    return this.request<ShareLink>(`/routes/${routeId}/share-links`, { method: 'POST', body: JSON.stringify(data) })
  }

  async updateShareLink(routeId: string, linkId: string, data: { label?: string; expiresAt?: string | null }): Promise<ShareLink> {
    return this.request<ShareLink>(`/routes/${routeId}/share-links/${linkId}`, { method: 'PATCH', body: JSON.stringify(data) })
  }

  /** Revoke one link: its URL answers 404 from now on, the other links keep working */
  async revokeShareLink(routeId: string, linkId: string): Promise<void> {
    return this.request(`/routes/${routeId}/share-links/${linkId}`, { method: 'DELETE' })
  }

  /** Revoke every link of the route (going Private) */
  async revokeAllShareLinks(routeId: string): Promise<void> {
    return this.request(`/routes/${routeId}/share-links`, { method: 'DELETE' })
  }

  /**
   * Route behind a share link (`?s=`), public or not. `isOwner` as for public routes. Expired: 410.
   * `preview`: the owner opening a rider's link (`&preview=1`); the backend skips the open
   * count only when the Bearer token is the owner's
   */
  async getSharedRoute(token: string, { preview = false } = {}) {
    return this.request<SharedRouteView>(`/routes/shared/${token}${preview ? `?${SHARE_PREVIEW_PARAM}=1` : ''}`)
  }

  /** POIs and notes behind a share link, no login needed */
  async loadSharedPois(token: string): Promise<POI[]> {
    return this.request<POI[]>(`/pois/shared/${token}`)
  }

  // POI endpoints
  /** Search along a saved route (`routeId`) or an unsaved one (`coordinates`, [lng, lat]) */
  async searchPois(
    target: { routeId: string } | { coordinates: [number, number][] },
    categories: POICategoryKey[],
    radius = 500,
  ) {
    // source 'local': RidePlanner's own OSM import (France, Spain), dataDate = its extract date.
    // stale: the live search was down, these are the last known places, fetched at fetchedAt
    return this.request<{
      pois: POI[]
      cached: boolean
      source?: 'local' | 'overpass'
      dataDate?: string
      stale?: boolean
      fetchedAt?: string
    }>('/pois/search', {
      method: 'POST',
      body: JSON.stringify({ ...target, categories, radius }),
    })
  }

  async getPoiCategories() {
    return this.request('/pois/categories')
  }

  async getSharedPois(): Promise<import('../types').SharedPoi[]> {
    return this.request<import('../types').SharedPoi[]>('/pois/shared')
  }

  async addSharedPoi(data: { name: string; category: string; lat: number; lng: number }): Promise<import('../types').SharedPoi> {
    return this.request<import('../types').SharedPoi>('/pois/shared', {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async removeSharedPoi(id: string): Promise<void> {
    return this.request(`/pois/shared/${id}`, { method: 'DELETE' })
  }

  async savePois(routeId: string, pois: import('../types').POI[]) {
    // The save DTO rejects unknown fields, so send exactly the persisted ones
    const body = pois.map(({ id, name, category, kind, lat, lng, distanceFromRoute, distanceAlongRoute, note, openingHours }) => ({
      id, name, category, lat, lng, distanceFromRoute, distanceAlongRoute,
      ...(kind ? { kind } : {}),
      ...(note ? { note } : {}),
      ...(openingHours ? { openingHours } : {}),
    }))
    return this.request(`/pois/route/${routeId}`, {
      method: 'POST',
      body: JSON.stringify({ pois: body }),
    })
  }

  async loadPois(routeId: string): Promise<import('../types').POI[]> {
    return this.request<import('../types').POI[]>(`/pois/route/${routeId}`)
  }

  // World v2 baked cells (login only; the cells themselves are public)
  /** Ask for the cells of a ride to be baked: the track as [lng, lat, ele] points, first point = the world's projection origin */
  async bakeWorld(track: Array<[number, number, number]>, signal?: AbortSignal): Promise<WorldBakePlan> {
    return this.request('/world/bake', { method: 'POST', body: JSON.stringify({ track }), signal })
  }

  async getWorldBake(jobId: string, signal?: AbortSignal): Promise<WorldBakeStatus> {
    return this.request(`/world/bake/${encodeURIComponent(jobId)}`, { signal })
  }

  // Cols (no login needed)
  async getColsInBbox(bbox: [number, number, number, number], signal?: AbortSignal): Promise<import('../lib/cols').ColSummary[]> {
    // At most 6 decimals: snapped edges like 45.050000000000004 failed the API's bbox check (400)
    return this.request(`/cols?bbox=${bbox.map((x) => Number(x.toFixed(6))).join(',')}`, { signal })
  }

  async searchCols(q: string, signal?: AbortSignal): Promise<import('../lib/cols').ColSummary[]> {
    return this.request(`/cols/search?q=${encodeURIComponent(q)}`, { signal })
  }

  async getCol(id: string, signal?: AbortSignal): Promise<import('../lib/cols').ColDetail> {
    return this.request(`/cols/${encodeURIComponent(id)}`, { signal })
  }

  /**
   * "Say the ride" switched on? { enabled, dailyLimit }; a 404 (ApiError) = off. No login needed,
   * and no token sent: the answer is the same for everyone
   */
  async getSayTheRideStatus(): Promise<{ enabled: boolean; dailyLimit: number }> {
    const response = await fetch(`${API_URL}/say-the-ride/status`)
    if (!response.ok) throw new ApiError(response.status, await response.text())
    return response.json()
  }

  /** Queue a sentence (login only): 202 { jobId, usedToday, dailyLimit } */
  async submitSayTheRide(sentence: string, start: Coordinate): Promise<import('../lib/say-the-ride').PlanSubmitted> {
    return this.request('/say-the-ride', { method: 'POST', body: JSON.stringify({ sentence, start: { lat: start.lat, lng: start.lng } }) })
  }

  /** The queued sentence's job: state, then the loops or a failure code */
  async getSayTheRideJob(jobId: string): Promise<import('../lib/say-the-ride').PlanStatus> {
    return this.request(`/say-the-ride/${encodeURIComponent(jobId)}`)
  }

  /** POIs and notes of a public route, no login needed */
  async loadPublicPois(routeId: string): Promise<import('../types').POI[]> {
    const response = await fetch(`${API_URL}/pois/public/${routeId}`)
    if (!response.ok) throw new Error(`Failed to load POIs: ${response.status}`)
    return response.json()
  }

  /**
   * Live presence beat (hooks/use-presence): fire and forget, never throws, never asks Auth0
   * (the caller passes a token only when one is already cached). 204 whatever happens
   */
  sendPresence(body: Record<string, string>, token: string | null): void {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (token) headers['Authorization'] = `Bearer ${token}`
    try {
      fetch(`${API_URL}/presence`, { method: 'POST', headers, body: JSON.stringify(body), keepalive: true }).catch(() => {})
    } catch {
      // No fetch (old browser): no presence
    }
  }
}

export const apiClient = new ApiClient()

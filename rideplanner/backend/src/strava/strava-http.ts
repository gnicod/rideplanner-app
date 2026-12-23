import { Injectable } from '@nestjs/common'

/** The few Strava calls we make, behind one seam so the spec never reaches strava.com */
export const STRAVA_BASE = 'https://www.strava.com'

export interface StravaTokenResponse {
  access_token: string
  refresh_token: string
  /** Unix seconds */
  expires_at: number
  athlete?: { id: number; firstname?: string; lastname?: string }
}

export interface StravaUploadStatus {
  id: number
  id_str?: string
  status: string
  error: string | null
  activity_id: number | null
}

export class StravaHttpError extends Error {
  constructor(
    readonly status: number,
    readonly duplicate = false,
  ) {
    super(`Strava HTTP ${status}`)
  }
}

@Injectable()
export class StravaHttp {
  async token(params: Record<string, string>): Promise<StravaTokenResponse> {
    return this.json<StravaTokenResponse>('/oauth/token', { method: 'POST', body: new URLSearchParams(params) })
  }

  async deauthorize(accessToken: string): Promise<void> {
    await this.json('/oauth/deauthorize', { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` } })
  }

  async upload(accessToken: string, fit: Buffer, fields: Record<string, string>): Promise<StravaUploadStatus> {
    const form = new FormData()
    for (const [k, v] of Object.entries(fields)) form.append(k, v)
    form.append(
      'file',
      new Blob([new Uint8Array(fit)], { type: 'application/octet-stream' }),
      `${fields.external_id || 'ride'}.fit`,
    )
    return this.json<StravaUploadStatus>('/api/v3/uploads', {
      method: 'POST',
      body: form,
      headers: { Authorization: `Bearer ${accessToken}` },
    })
  }

  async uploadStatus(accessToken: string, id: string): Promise<StravaUploadStatus> {
    return this.json<StravaUploadStatus>(`/api/v3/uploads/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
  }

  private async json<T>(path: string, init: RequestInit): Promise<T> {
    const res = await fetch(`${STRAVA_BASE}${path}`, { ...init, redirect: 'error', signal: AbortSignal.timeout(15000) })
    const text = await res.text()
    if (!res.ok) throw new StravaHttpError(res.status, /duplicate/i.test(text))
    return (text ? JSON.parse(text) : {}) as T
  }
}

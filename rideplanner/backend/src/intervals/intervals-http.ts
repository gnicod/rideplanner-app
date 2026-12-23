import { BadGatewayException, BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, UnprocessableEntityException } from '@nestjs/common'

function athleteId(value: unknown) {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
}

const ORIGIN = 'https://intervals.icu'
export const SCOPES = ['ACTIVITY:READ', 'WELLNESS:READ']

@Injectable()
export class IntervalsHttp {
  private async request(path: string, init: RequestInit): Promise<unknown> {
    try {
      const res = await fetch(ORIGIN + path, { ...init, signal: AbortSignal.timeout(8000), redirect: 'error' })
      // Keep the failure categories distinct without forwarding any provider payload.
      if (path === '/api/oauth/token') {
        if (res.status === 400) throw new BadRequestException('Intervals.icu rejected the authorization code')
        if (res.status === 401 || res.status === 403) throw new ForbiddenException('Intervals.icu refused authorization')
      }
      if (init.method === 'DELETE' && (res.ok || res.status === 401)) return null
      if (res.status === 401 || res.status === 403) throw new ConflictException('Reconnect Intervals.icu')
      if (!res.ok) throw new Error()
      return await res.json()
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error
      // Do not log provider response bodies, bearer tokens or wellness records.
      throw new BadGatewayException('Intervals.icu unavailable')
    }
  }

  async exchange(clientId: string, secret: string, code: string, redirect: string) {
    const response = (await this.request('/api/oauth/token', {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: new URLSearchParams({ client_id: clientId, client_secret: secret, code, redirect_uri: redirect }),
    })) as { access_token?: unknown; scope?: unknown; athlete?: { id?: unknown } } | null
    const token = response?.access_token
    const id = athleteId(response?.athlete?.id)
    if (typeof token !== 'string' || !token || !/^i?\d+$/.test(id))
      throw new BadGatewayException('Invalid athlete response')
    const scopes = typeof response?.scope === 'string' ? response.scope.split(/[,\s]+/) : []
    // Intervals.icu grants one level per resource. WRITE includes READ.
    // The authorization request still asks only for the two required read permissions.
    const canRead = (resource: string) => scopes.includes(resource + ':READ') || scopes.includes(resource + ':WRITE')
    if (!canRead('ACTIVITY') || !canRead('WELLNESS')) {
      await this.revoke(token)
      throw new UnprocessableEntityException('Activity and wellness permissions required')
    }
    return { token, id, calendarRead: canRead('CALENDAR') }
  }

  personalHeader(key: string) {
    return 'Basic ' + Buffer.from('API_KEY:' + key).toString('base64')
  }

  async verifyPersonal(id: string, key: string) {
    // Athlete 0 is always the owner of the presented key, including for coaches.
    const athlete = (await this.request('/api/v1/athlete/0', {
      headers: { Authorization: this.personalHeader(key) },
    })) as { id?: unknown } | null
    if (athleteId(athlete?.id) !== id) throw new ConflictException('Athlete mismatch')
  }

  async list(
    athleteId: string,
    authorization: string,
    resource: 'wellness' | 'activities' | 'events',
    oldest: string,
    newest: string,
  ) {
    const params = new URLSearchParams({ oldest, newest })
    if (resource === 'events') {
      params.set('category', 'WORKOUT')
      params.set('resolve', 'true')
    }
    const data = await this.request(`/api/v1/athlete/${encodeURIComponent(athleteId)}/${resource}?${params}`, {
      headers: { Authorization: authorization, Accept: 'application/json' },
    })
    if (!Array.isArray(data)) throw new BadGatewayException('Invalid Intervals.icu response')
    return data as unknown[]
  }

  async streams(id: string, authorization: string, powerOnly = false) {
    const types = powerOnly ? 'time,watts' : 'time,latlng,altitude,watts,heartrate'
    return this.request('/api/v1/activity/' + encodeURIComponent(id) + '/streams.json?types=' + types, {
      headers: { Authorization: authorization, Accept: 'application/json' },
    })
  }

  async sendWorkout(athlete: string, authorization: string, event: object) {
    const data = await this.request('/api/v1/athlete/' + encodeURIComponent(athlete) + '/events/bulk?upsert=true', {
      method: 'POST',
      headers: { Authorization: authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify([event]),
    })
    const result: unknown = Array.isArray(data) ? data[0] : null
    if (!result || typeof result !== 'object' || !('id' in result) || !result.id)
      throw new BadGatewayException('Workout not confirmed')
    return { sent: true }
  }

  async revoke(token: string) {
    await this.request('/api/v1/disconnect-app', { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } })
  }
}

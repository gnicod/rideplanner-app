import { BadRequestException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { createHash, randomBytes } from 'node:crypto'
import { In, MoreThan, Repository } from 'typeorm'
import { Route } from '../routes/entities/route.entity'
import { recordedPower } from '../rides/recorded-power'
import { Ride } from '../rides/entities/ride.entity'
import { timerGaps, writeActivityFit } from '../shared/fit-activity'
import { UsersService } from '../users/users.service'
import type { StravaAccountExchangeDto, StravaExchangeDto } from './dto/strava.dto'
import { StravaAccount } from './entities/strava-account.entity'
import { StravaLink } from './entities/strava-link.entity'
import { StravaUpload } from './entities/strava-upload.entity'
import {
  STRAVA_BASE,
  StravaHttp,
  StravaHttpError,
  type StravaTokenResponse,
  type StravaUploadStatus,
} from './strava-http'
import { STRAVA_CONFIG, type StravaConfig } from './strava.config'
import { seal, unseal } from './token-crypto'

type Auth0User = { auth0Id: string; email?: string; name?: string }
const digest = (state: string) => createHash('sha256').update(state).digest('hex')
const unavailable = () => new ServiceUnavailableException('Strava unavailable')
const id = (value: unknown) =>
  typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value)
    ? value
    : typeof value === 'number' && Number.isSafeInteger(value) && value > 0
      ? String(value)
      : null

// Use only the saved sensor track. No positions, heart rate, Coach or race metadata.
export function trainerFit({ track: t, startedAt }: Ride, identifyCreator = true) {
  const absent = Number.NaN
  const samples = t.t.map((mt, i) => ({
    mt,
    ts: startedAt.getTime() + t.ts[i] * 1000,
    dist: t.d[i],
    speed: t.speed[i],
    w: t.w[i] < 0 ? undefined : t.w[i],
    rpm: t.rpm[i] < 0 ? undefined : t.rpm[i],
    lat: absent,
    lon: absent,
    ele: absent,
  }))
  return Buffer.from(writeActivityFit(samples, [], [], identifyCreator))
}

function result(u: StravaUploadStatus): Pick<StravaUpload, 'phase' | 'activityId' | 'uploadId'> {
  const uploadId = id(u.id_str ?? u.id)
  if (u.error) return { phase: /duplicate/i.test(u.error) ? 'duplicate' : 'failed', activityId: null, uploadId }
  const activityId = id(u.activity_id)
  return { uploadId, activityId, phase: activityId ? 'done' : uploadId ? 'processing' : 'unknown' }
}

const credit = 'Recorded with RidePlanner · https://rideplanner.app'

export function stravaDescription(text = '') {
  if (text.split(/\r?\n/).some(line => line.trim() === credit)) return text
  return text.trim() ? text + '\n\n' + credit : credit
}

function view(ride: Ride, job: StravaUpload | null, title: string) {
  const gaps = timerGaps(ride.track.ts, ride.track.t)
  const stale = job?.phase === 'sending' && Date.now() - job.updatedAt.getTime() > 90000
  return {
    rideId: ride.clientId,
    title,
    ...((!job || job.phase === 'ready' || job.phase === 'failed') && {
      description: stravaDescription(ride.achievements?.activityDescription ?? ''),
    }),
    startedAt: ride.startedAt,
    movingS: ride.movingS,
    elapsedS: ride.track.ts[ride.track.ts.length - 1] - ride.track.ts[0],
    distanceM: ride.distanceM,
    gaps: gaps.length <= 100 ? gaps : undefined,
    phase: stale ? 'unknown' : (job?.phase ?? 'ready'),
    activityId: job?.phase === 'done' ? job.activityId : null,
  }
}

@Injectable()
export class StravaService {
  constructor(
    @InjectRepository(StravaAccount) private readonly repo: Repository<StravaAccount>,
    @InjectRepository(Ride) private readonly rides: Repository<Ride>,
    @InjectRepository(StravaUpload) private readonly jobs: Repository<StravaUpload>,
    @InjectRepository(StravaLink) private readonly links: Repository<StravaLink>,
    @Inject(STRAVA_CONFIG) private readonly config: StravaConfig,
    private readonly http: StravaHttp,
    private readonly usersService: UsersService,
  ) {}

  private async userId(u: Auth0User) {
    if (!this.config.enabled || !u.auth0Id) throw new NotFoundException()
    const user = await this.usersService.findByAuth0Id(u.auth0Id)
    if (!user) throw new NotFoundException()
    return user.id
  }

  private async ride(u: Auth0User, clientId: string) {
    const ride = await this.rides.findOneBy({ userId: await this.userId(u), clientId })
    if (!ride || recordedPower(ride) !== 'measured')
      throw new NotFoundException()
    return ride
  }

  async status(u: Auth0User) {
    if (!this.config.enabled || !u.auth0Id) return { enabled: false, connected: false }
    const user = await this.usersService.findByAuth0Id(u.auth0Id)
    const connected = !!user && (await this.repo.existsBy({ userId: user.id }))
    return { enabled: true, connected }
  }

  async connectAccount(u: Auth0User) {
    if (!this.config.enabled || !u.auth0Id) throw new NotFoundException()
    // A first-time rider may not have saved anything yet.
    const user =
      (await this.usersService.findByAuth0Id(u.auth0Id)) ??
      (await this.usersService.createOrUpdateFromAuth0({
        auth0Id: u.auth0Id,
        email: u.email || u.auth0Id,
        name: u.name || u.email || u.auth0Id,
      }))
    if (await this.repo.existsBy({ userId: user.id })) throw new BadRequestException()
    const state = randomBytes(32).toString('base64url')
    await this.links.upsert(
      {
        userId: user.id,
        stateHash: digest(state),
        stateUntil: new Date(Date.now() + 600000),
      },
      ['userId'],
    )
    return this.authorize(state)
  }

  async exchangeAccount(u: Auth0User, dto: StravaAccountExchangeDto) {
    const userId = await this.userId(u)
    const claim = await this.links.delete({
      userId,
      stateHash: digest(dto.state),
      stateUntil: MoreThan(new Date()),
    })
    if (!claim.affected) throw new BadRequestException()
    return this.linkAccount(userId, dto)
  }

  async connectUrl(u: Auth0User, clientId: string) {
    const ride = await this.ride(u, clientId)
    const state = randomBytes(32).toString('base64url')
    await this.jobs.upsert(
      {
        rideId: ride.id,
        stateHash: digest(state),
        stateUntil: new Date(Date.now() + 600000),
      },
      ['rideId'],
    )
    return this.authorize(state)
  }

  private authorize(state: string) {
    const q = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      response_type: 'code',
      approval_prompt: 'auto',
      scope: 'activity:write',
      state,
    })
    return { url: STRAVA_BASE + '/oauth/authorize?' + q }
  }

  async exchange(u: Auth0User, dto: StravaExchangeDto) {
    const ride = await this.ride(u, dto.rideId)
    const claim = await this.jobs.update(
      {
        rideId: ride.id,
        stateHash: digest(dto.state),
        stateUntil: MoreThan(new Date()),
      },
      { stateHash: null, stateUntil: null },
    )
    if (!claim.affected) throw new BadRequestException()
    return this.linkAccount(ride.userId, dto)
  }

  private async linkAccount(userId: string, dto: StravaAccountExchangeDto) {
    const granted = dto.scope?.split(/[, ]+/)
    if (
      (await this.repo.existsBy({ userId })) ||
      !granted?.includes('activity:write') ||
      granted.some((scope) => scope !== 'read' && scope !== 'activity:write')
    )
      throw new BadRequestException()
    try {
      const t = await this.http.token({
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        code: dto.code,
        grant_type: 'authorization_code',
      })
      const athleteId = id(t.athlete?.id)
      if (!athleteId) {
        if (t.access_token) await this.http.deauthorize(t.access_token)
        throw new BadRequestException()
      }
      // A stale callback must never replace a link completed from another tab.
      await this.repo.insert({
        userId,
        athleteId,
        athleteName: '',
        ...this.credentials(t),
        scope: 'activity:write',
      })
      return { enabled: true, connected: true }
    } catch {
      // Never pass token endpoint bodies or query parameters to logs, Sentry or clients.
      throw unavailable()
    }
  }

  async disconnect(u: Auth0User) {
    const userId = await this.userId(u)
    await this.links.delete({ userId })
    const acc = await this.repo.findOneBy({ userId })
    if (!acc) return
    try {
      await this.http.deauthorize(await this.accessToken(acc))
    } catch {
      // Forget the local link even when the grant has already been revoked.
    }
    await this.repo.delete({ userId })
  }

  private async title(ride: Ride, language = '') {
    const clean = (value?: string) => Array.from((value ?? '').replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim()).slice(0, 128).join('')
    const saved = clean(ride.achievements?.activityTitle)
    if (saved) return saved
    if (ride.routeId) {
      const route = await this.rides.manager.findOne(Route, {
        select: { name: true }, where: { id: ride.routeId, userId: ride.userId },
      })
      const name = clean(route?.name)
      if (name) return name
    }
    const locale = language.split(/[-,;]/)[0].toLowerCase()
    return locale === 'fr' ? 'Vélo en intérieur' : locale === 'es' ? 'Ciclismo de interior' : 'Indoor cycling'
  }

  async upload(u: Auth0User, clientId: string, language?: string, previewedDescription?: string) {
    const ride = await this.ride(u, clientId)
    const acc = await this.account(ride.userId)
    const title = await this.title(ride, language)
    const rideId = ride.id
    // Cached clients cannot preview attribution. Preserve their previous upload
    // behavior. Never send client-supplied text or silently replace a stale preview.
    const description = stravaDescription(ride.achievements?.activityDescription ?? '')
    const reviewed = previewedDescription !== undefined
    if (reviewed && previewedDescription !== description) throw new BadRequestException('Refresh the ride preview')
    // Commit the claim before the network call. No transaction rollback can replay a POST.
    await this.jobs.createQueryBuilder().insert().values({ rideId }).orIgnore().execute()
    const claim = await this.jobs.update(
      { rideId, phase: In(['ready', 'failed']) },
      { phase: 'sending', activityId: null, uploadId: null },
    )
    if (claim.affected) {
      let patch: Partial<StravaUpload>
      let attempted = false
      try {
        const fit = trainerFit(ride, reviewed)
        patch = result(
          await this.call(acc, (token) => {
            attempted = true
            return this.http.upload(token, fit, {
              data_type: 'fit',
              name: title,
              ...(reviewed && { description }),
              external_id: clientId,
              trainer: '1',
              sport_type: 'VirtualRide',
            })
          }),
        )
      } catch (e) {
        // A lost response may have created an activity. Only definite rejections can be retried.
        const rejected = e instanceof StravaHttpError && [400, 401, 403, 413, 422, 429].includes(e.status)
        patch = {
          phase:
            e instanceof StravaHttpError && e.duplicate ? 'duplicate' : !attempted || rejected ? 'failed' : 'unknown',
        }
      }
      await this.jobs.update({ rideId, phase: 'sending' }, patch)
    }
    return view(ride, await this.jobs.findOneByOrFail({ rideId }), title)
  }

  async uploadStatus(u: Auth0User, clientId: string, language?: string) {
    const ride = await this.ride(u, clientId)
    const title = await this.title(ride, language)
    const rideId = ride.id
    const job = await this.jobs.findOneBy({ rideId })
    if (job?.phase !== 'processing' || !job.uploadId) return view(ride, job, title)
    const uploadId = job.uploadId
    const acc = await this.repo.findOneBy({ userId: ride.userId })
    if (!acc) return view(ride, job, title)
    try {
      const patch = result(await this.call(acc, (token) => this.http.uploadStatus(token, uploadId)))
      if (patch.uploadId !== uploadId) throw unavailable()
      if (patch.phase !== 'processing') {
        await this.jobs.update({ rideId, uploadId, phase: 'processing' }, patch)
      }
    } catch {
      throw unavailable()
    }
    return view(ride, await this.jobs.findOneByOrFail({ rideId }), title)
  }

  private async account(userId: string) {
    const acc = await this.repo.findOneBy({ userId })
    if (!acc) throw new NotFoundException()
    return acc
  }

  private credentials(t: StravaTokenResponse) {
    if (!t.access_token || !t.refresh_token || !Number.isSafeInteger(t.expires_at)) throw unavailable()
    return {
      accessToken: seal(this.config.tokenKey, t.access_token),
      refreshToken: seal(this.config.tokenKey, t.refresh_token),
      expiresAt: String(t.expires_at),
    }
  }

  private async call<T>(acc: StravaAccount, fn: (token: string) => Promise<T>): Promise<T> {
    const token = await this.accessToken(acc)
    try {
      return await fn(token)
    } catch (err) {
      if (!(err instanceof StravaHttpError) || err.status !== 401) throw err
      // A 401 definitely rejected the original request, even if refresh fails.
      const refreshed = await this.accessToken(acc, true).catch(() => {
        throw err
      })
      return fn(refreshed)
    }
  }

  private async accessToken(acc: StravaAccount, force = false): Promise<string> {
    if (!force && Number(acc.expiresAt) - 120 > Date.now() / 1000) return unseal(this.config.tokenKey, acc.accessToken)
    try {
      const t = await this.http.token({
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        grant_type: 'refresh_token',
        refresh_token: unseal(this.config.tokenKey, acc.refreshToken),
      })
      const credentials = this.credentials(t)
      const saved = await this.repo.update({ userId: acc.userId, refreshToken: acc.refreshToken }, credentials)
      if (!saved.affected) throw unavailable()
      Object.assign(acc, credentials)
      return t.access_token
    } catch (e) {
      if (e instanceof StravaHttpError && [400, 401].includes(e.status)) {
        await this.repo.delete({ userId: acc.userId, refreshToken: acc.refreshToken }).catch(() => {
          throw unavailable()
        })
      }
      throw unavailable()
    }
  }
}

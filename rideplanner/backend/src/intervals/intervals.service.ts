import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { createHash, randomBytes } from 'crypto'
import { IsNull, MoreThan, Repository } from 'typeorm'
import { seal, unseal } from '../strava/token-crypto'
import { IntervalsAccount } from './intervals-account.entity'
import { IntervalsHttp, SCOPES } from './intervals-http'
import { scheduledWorkout } from './scheduled-workout'
import { activityDetail, deviceEvent } from './activity-detail'
import { cyclingSummary, dayOffset, readinessReport, rows, trainingLoad, trainingTrend } from './readiness'

export const INTERVALS_CONFIG = Symbol('INTERVALS_CONFIG')
export function intervalsConfig(env: NodeJS.ProcessEnv) {
  const clientId = env.INTERVALS_CLIENT_ID?.trim()
  const secret = env.INTERVALS_CLIENT_SECRET?.trim()
  const redirect = env.INTERVALS_REDIRECT_URI?.trim()
  const key = Buffer.from(env.INTERVALS_TOKEN_KEY?.trim() ?? '', 'base64')
  if (env.INTERVALS_ENABLED !== 'true' || key.length !== 32) return null
  const owner = env.INTERVALS_PERSONAL_SUB?.trim()
  const oauth =
    clientId &&
    secret &&
    redirect &&
    (env.CORS_ORIGIN || 'http://localhost:5173').split(',').some(origin =>
      /^(https:\/\/|http:\/\/localhost:)/.test(origin.trim()) &&
      redirect === origin.trim() + '/ride/intervals-callback',
    )
      ? { clientId, secret, redirect }
      : null
  return owner || oauth ? { owner, oauth, key } : null
}

const digest = (state: string) => createHash('sha256').update(state).digest('hex')

@Injectable()
export class IntervalsService {
  constructor(
    @InjectRepository(IntervalsAccount) private readonly repo: Repository<IntervalsAccount>,
    @Inject(INTERVALS_CONFIG) private readonly config: ReturnType<typeof intervalsConfig>,
    private readonly http: IntervalsHttp,
  ) {}

  async status(auth0Id: string) {
    if (!this.enabled(auth0Id)) return { enabled: false, connected: false }
    const row = await this.repo.findOneBy({ auth0Id })
    return {
      enabled: true,
      connected: !!row?.athleteId,
      calendarRead: !!row?.athleteId && row.calendarRead,
      athleteId: row?.athleteId ?? null,
      oauth: !!this.config?.oauth,
      oauthOrigin: this.config?.oauth ? new URL(this.config.oauth.redirect).origin : null,
      personal: this.config?.owner === auth0Id,
    }
  }

  private enabled(auth0Id: string) {
    return !!auth0Id && !!this.config && (!!this.config.oauth || this.config.owner === auth0Id)
  }

  async personal(auth0Id: string, athleteId: string, apiKey: string, calendarRead = false) {
    if (!auth0Id || !this.config || this.config.owner !== auth0Id) throw new NotFoundException()
    await this.http.verifyPersonal(athleteId, apiKey)
    await this.repo.upsert({ auth0Id }, ['auth0Id'])
    const saved = await this.repo.update(
      { auth0Id, athleteId: IsNull() },
      {
        athleteId,
        personal: true,
        calendarRead,
        accessToken: seal(this.config.key, apiKey),
        stateHash: null,
        stateUntil: null,
      },
    )
    if (!saved.affected) throw new ConflictException('Disconnect before linking a different account')
    return this.status(auth0Id)
  }

  async connect(auth0Id: string, calendar = false, calendarRead = false) {
    if (!this.config?.oauth) throw new NotFoundException()
    if ((await this.status(auth0Id)).connected) throw new ConflictException('Already connected')
    const state = randomBytes(32).toString('base64url')
    await this.repo.upsert({ auth0Id }, ['auth0Id'])
    const pending = await this.repo.update(
      { auth0Id, athleteId: IsNull() },
      {
        stateHash: digest(state),
        stateUntil: new Date(Date.now() + 600000),
        calendarRead,
      },
    )
    if (!pending.affected) throw new ConflictException('Already connected')
    // Intervals.icu accepts one level per resource. WRITE implies READ,
    // but calendarRead separately records whether Coach may fetch events.
    const calendarScope = calendar ? 'CALENDAR:WRITE' : calendarRead ? 'CALENDAR:READ' : null
    const params = new URLSearchParams({
      client_id: this.config.oauth.clientId,
      redirect_uri: this.config.oauth.redirect,
      scope: (calendarScope ? [...SCOPES, calendarScope] : SCOPES).join(','),
      state,
    })
    return { url: 'https://intervals.icu/oauth/authorize?' + params.toString() }
  }

  async exchange(auth0Id: string, code: string, state: string) {
    if (!this.config?.oauth) throw new NotFoundException()
    // Claim exactly once, including across pods. Disconnect or a new flow invalidates this claim.
    const claim = randomBytes(32).toString('hex')
    const result = await this.repo.update(
      { auth0Id, athleteId: IsNull(), stateHash: digest(state), stateUntil: MoreThan(new Date()) },
      { stateHash: claim, stateUntil: null },
    )
    if (!result.affected) throw new BadRequestException('Invalid or expired connection')
    const { id, token, calendarRead } = await this.http.exchange(
      this.config.oauth.clientId,
      this.config.oauth.secret,
      code,
      this.config.oauth.redirect,
    )
    const saved = await this.repo.update(
      { auth0Id, stateHash: claim },
      {
        athleteId: id,
        // Keep the requested preference only if the provider granted it.
        ...(!calendarRead && { calendarRead: false }),
        accessToken: seal(this.config.key, token),
        stateHash: null,
      },
    )
    if (!saved.affected) {
      await this.http.revoke(token)
      throw new ConflictException('Connection cancelled')
    }
    return this.status(auth0Id)
  }

  private async account(auth0Id: string) {
    if (!this.config) return null
    const row = await this.repo.findOne({
      where: { auth0Id },
      select: {
        athleteId: true,
        accessToken: true,
        personal: true,
        calendarRead: true,
      },
    })
    if (!row?.athleteId || !row.accessToken) return null
    if (row.personal && this.config.owner !== auth0Id) throw new ConflictException('Personal link disabled')
    try {
      const token = unseal(this.config.key, row.accessToken)
      return {
        id: row.athleteId,
        token,
        personal: row.personal,
        calendarRead: row.calendarRead,
      }
    } catch {
      throw new ServiceUnavailableException('Connection key unavailable')
    }
  }

  async disconnect(auth0Id: string) {
    if (!this.config) throw new NotFoundException()
    const row = await this.repo.findOneBy({ auth0Id })
    if (!row) return
    // A personal key is shared with the rider’s other tools. Only forget our copy.
    if (row.personal || !row.athleteId) {
      await this.repo.delete({ auth0Id, athleteId: row.athleteId ?? IsNull(), personal: row.personal })
      return
    }
    const account = await this.account(auth0Id)
    if (account && !account.personal) {
      await this.http.revoke(account.token)
      await this.repo.delete({ auth0Id, athleteId: account.id, personal: false })
    }
  }

  private async access(auth0Id: string) {
    const account = this.enabled(auth0Id) && (await this.account(auth0Id))
    if (!account) throw new NotFoundException()
    return {
      id: account.id,
      authorization: account.personal ? this.http.personalHeader(account.token) : 'Bearer ' + account.token,
    }
  }

  async activity(auth0Id: string, key: string, date: string, powerOnly = false) {
    if (
      typeof key !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,64}$/.test(key) ||
      typeof date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      Date.parse(date) < 0 ||
      Date.parse(date) > Date.now() + 86400000
    )
      throw new BadRequestException('Invalid activity')
    const { id, authorization } = await this.access(auth0Id)
    // The provider token may have coaching privileges for other athletes.
    const end = dayOffset(date, 1)
    const list = await this.http.list(id, authorization, 'activities', dayOffset(date, -1), end)
    if (!cyclingSummary(list, end, 3).rides.some((r) => r.id === key)) throw new NotFoundException()
    const detail = activityDetail(await this.http.streams(key, authorization, powerOnly))
    return powerOnly ? { best: detail.best } : detail
  }

  async sendWorkout(auth0Id: string, body: unknown) {
    const event = deviceEvent(body)
    const { id, authorization } = await this.access(auth0Id)
    return this.http.sendWorkout(id, authorization, event)
  }

  async context(auth0Id: string, date: string, view: 'today' | 'history' = 'today', period = '28', planned = false) {
    if (!this.enabled(auth0Id)) return { enabled: false, connected: false }
    const history = view === 'history'
    if (!['7', '28', '90', '365'].includes(period)) throw new BadRequestException('Invalid period')
    const count = history ? Number(period) : 14
    if (
      typeof date !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      dayOffset(date, 0) !== date ||
      Date.parse(date) > Date.now() + 86400000 ||
      (history ? Date.parse(date) < 0 : Date.parse(date) < Date.now() - 2 * 86400000)
    ) {
      throw new BadRequestException('Invalid local day')
    }
    const account = await this.account(auth0Id)
    if (!account) return { enabled: true, connected: false }
    const { id, token } = account
    const authorization = account.personal ? this.http.personalHeader(token) : 'Bearer ' + token
    const readCalendar = planned && !history && account.calendarRead
    const [health, activities, events] = await Promise.allSettled([
      this.http.list(id, authorization, 'wellness', dayOffset(date, history ? -count - 27 : -28), date),
      this.http.list(id, authorization, 'activities', dayOffset(date, 1 - count), date),
      readCalendar ? this.http.list(id, authorization, 'events', date, date) : null,
    ])
    const rides = activities.status === 'fulfilled' ? activities.value : []
    const scheduled = readCalendar && events.status === 'fulfilled' ? scheduledWorkout(events.value, date, rides) : null
    if (!scheduled) {
      for (const result of [health, activities]) {
        if (result.status === 'rejected' && result.reason instanceof ConflictException) throw result.reason
      }
      if (health.status === 'rejected' && activities.status === 'rejected')
        throw new ServiceUnavailableException('Intervals.icu unavailable')
    }
    const wellness = health.status === 'fulfilled' ? health.value : []
    const summary = cyclingSummary(rides, date, count)
    const common = {
      enabled: true,
      connected: true,
      date,
      athleteId: id,
      wellnessAvailable: health.status === 'fulfilled',
      activitiesAvailable: activities.status === 'fulfilled',
      rides: summary.rides,
    }
    if (history) return { ...common, days: trainingTrend(wellness, date, count) }
    const today = rows(wellness)
      .filter(row => row.id === date)
      .at(-1)
    return {
      ...common,
      ...(readCalendar && {
        scheduled,
        calendarState:
          events.status === 'fulfilled'
            ? 'ready'
            : events.reason instanceof ConflictException
              ? 'reconnect'
              : 'offline',
      }),
      ftp: summary.ftp,
      load: today ? trainingLoad(today) : null,
      ...(health.status === 'fulfilled'
        ? readinessReport(health.value, date)
        : { readiness: null, pendingSignals: null }),
    }
  }
}

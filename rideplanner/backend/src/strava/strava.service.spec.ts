import { StravaAccountExchangeDto, StravaExchangeDto, StravaUploadDto } from './dto/strava.dto'
import { ValidationPipe } from '@nestjs/common'
import { randomBytes } from 'node:crypto'
import { Repository } from 'typeorm'
import { Ride } from '../rides/entities/ride.entity'
import { fitCrc } from '../shared/fit-activity'
import { UsersService } from '../users/users.service'
import { StravaAccount } from './entities/strava-account.entity'
import { StravaLink } from './entities/strava-link.entity'
import { StravaUpload } from './entities/strava-upload.entity'
import { stravaConfig } from './strava.config'
import { StravaHttp, StravaHttpError } from './strava-http'
import { StravaService, stravaDescription, trainerFit } from './strava.service'

const credit = 'Recorded with RidePlanner · https://rideplanner.app'

it('appends the exact credit once and preserves multi-line text', () => {
  const text = 'Mon tour\r\nDeuxième ligne'
  expect(stravaDescription()).toBe(credit)
  expect(stravaDescription(text)).toBe(text + '\n\n' + credit)
  expect(stravaDescription(stravaDescription(text))).toBe(stravaDescription(text))
})

it('binds the description to the saved ride preview and omits it after completion', async () => {
  const { service, http, link, ride } = setup()
  ride.achievements = { activityDescription: 'Cadence libre', ascent: 0, completed: false, power: [] }
  await link()
  const preview = await service.uploadStatus(user, rideId)
  expect(preview.description).toBe('Cadence libre\n\n' + credit)
  await expect(service.upload(user, rideId, 'fr', 'different')).rejects.toThrow('Refresh')
  expect(http.upload).not.toHaveBeenCalled()
  http.upload.mockResolvedValue({ id: 42, activity_id: 51 })
  const done = await service.upload(user, rideId, 'fr', preview.description)
  expect(done.description).toBeUndefined()
  expect(http.upload.mock.calls[0][2].description).toBe(preview.description)
  await service.upload(user, rideId, 'fr', preview.description)
  expect(http.upload).toHaveBeenCalledTimes(1)
})

const user = { auth0Id: 'owner' }
const rideId = 'ride-1800000000000-abcde'
const env = {
  STRAVA_ENABLED: 'true',
  STRAVA_TOKEN_KEY: randomBytes(32).toString('base64'),
  STRAVA_CLIENT_ID: '456',
  STRAVA_CLIENT_SECRET: randomBytes(16).toString('hex'),
  CORS_ORIGIN: 'https://ride.rideplanner.app',
  STRAVA_REDIRECT_URI: 'https://ride.rideplanner.app/ride/strava-callback',
}
const credentials = () => ({
  athlete: { id: 123 },
  access_token: randomBytes(24).toString('hex'),
  refresh_token: randomBytes(24).toString('hex'),
  expires_at: Math.floor(Date.now() / 1000) + 3600,
})

function setup() {
  const ride = {
    id: 'db-id',
    userId: 'user-id',
    clientId: rideId,
    startedAt: new Date(1800000000000),
    movingS: 2,
    finishedTrainer: true,
    track: {
      t: [0, 1, 2],
      ts: [0, 1, 8],
      d: [0, 5, 10],
      speed: [5, 5, 5],
      w: [123, -1, 201],
      rpm: [89, -1, 90],
      bpm: [121, 122, 123],
    },
  } as Ride
  const http = {
    token: jest.fn(async () => credentials()),
    deauthorize: jest.fn(),
    upload: jest.fn(),
    uploadStatus: jest.fn(),
  }
  const job = { phase: 'ready' } as StravaUpload
  const account = {} as StravaAccount
  const jobs = {
    upsert: async (data: Partial<StravaUpload>) => Object.assign(job, data),
    createQueryBuilder() {
      return this
    },
    insert() {
      return this
    },
    values() {
      return this
    },
    orIgnore() {
      return this
    },
    execute() {},
    update: async (where, data) => {
      if (where.stateHash && (where.stateHash !== job.stateHash || Number(job.stateUntil) <= Date.now()))
        return { affected: 0 }
      if (
        where.phase &&
        !(typeof where.phase === 'string' ? where.phase === job.phase : where.phase.value.includes(job.phase))
      )
        return { affected: 0 }
      Object.assign(job, data, { updatedAt: new Date() })
      return { affected: 1 }
    },
    findOneBy: async () => ({ ...job }),
    findOneByOrFail: async () => ({ ...job }),
  } as unknown as Repository<StravaUpload>
  const pending = new Map<string, StravaLink>()
  const links = {
    upsert: async (value: StravaLink) => pending.set(value.userId, value),
    delete: async ({ userId, stateHash }) => {
      const row = pending.get(userId)
      if (!row || (stateHash && (row.stateHash !== stateHash || +row.stateUntil <= Date.now()))) return { affected: 0 }
      pending.delete(userId)
      return { affected: 1 }
    },
  } as unknown as Repository<StravaLink>
  const accounts = {
    insert: async (data) => Object.assign(account, data),
    existsBy: async ({ userId }) => account.userId === userId,
    findOneBy: async ({ userId }) => (account.userId === userId ? { ...account } : null),
    update: async (_, data) => {
      Object.assign(account, data)
      return { affected: 1 }
    },
    delete: async () => {
      account.userId = ''
    },
  } as unknown as Repository<StravaAccount>
  const route = jest.fn()
  const rides = {
    manager: { findOne: route },
    findOneBy: async (where) => (Object.entries(where).every(([key, value]) => ride[key] === value) ? ride : null),
  } as unknown as Repository<Ride>
  const users = {
    createOrUpdateFromAuth0: jest.fn(async () => ({ id: 'user-id' })),
    findByAuth0Id: async (sub: string) => ({
      id: sub === user.auth0Id ? 'user-id' : 'other-id',
    }),
  } as unknown as UsersService
  const service = new StravaService(
    accounts,
    rides,
    jobs,
    links,
    stravaConfig(env),
    http as unknown as StravaHttp,
    users,
  )
  const challenge = async () => {
    const { url } = await service.connectUrl(user, rideId)
    const query = new URL(url).searchParams
    expect(query.get('scope')).toBe('activity:write')
    expect(query.get('redirect_uri')).toBe(env.STRAVA_REDIRECT_URI)
    expect(url.includes(env.STRAVA_CLIENT_SECRET)).toBe(false)
    return {
      rideId,
      code: 'synthetic',
      state: query.get('state')!,
      scope: 'read,activity:write',
    }
  }
  const link = async () => service.exchange(user, await challenge())
  const settings = async () => {
    const { url } = await service.connectAccount(user)
    const query = new URL(url).searchParams
    expect(query.get('scope')).toBe('activity:write')
    expect(query.has('rideId')).toBe(false)
    return {
      code: 'synthetic',
      state: query.get('state')!,
      scope: 'activity:write',
    }
  }
  return {
    service,
    route,
    job,
    http,
    account,
    ride,
    challenge,
    link,
    pending,
    settings,
    users,
  }
}

it('exports an original pre-marker recording with a late meter, retaining gaps, owner, start and deduplication', async () => {
  const { service, ride, http, settings } = setup()
  const id = 'ride-1700000000000-d3fg4'
  Object.assign(ride, { clientId: id, startedAt: new Date(1700000000000), createdAt: new Date(1700000010000),
    routeKey: '120:34512:abc', distanceM: 10, finishedTrainer: false })
  delete ride.track.bpm
  ride.track.w = [-1, -1, 205]
  const before = trainerFit(ride)
  await expect(service.uploadStatus({ auth0Id: 'other' }, id)).rejects.toThrow('Not Found')
  expect(await service.uploadStatus(user, id)).toMatchObject({
    phase: 'ready', startedAt: ride.startedAt, elapsedS: 8, movingS: 2, distanceM: 10, gaps: [[2, 8]],
  })
  await service.exchangeAccount(user, await settings())
  expect(http.upload).not.toHaveBeenCalled()
  http.upload.mockResolvedValue({ id: 345, activity_id: 678 })
  await service.upload(user, id, undefined, credit)
  await service.upload(user, id, undefined, credit)
  expect(http.upload).toHaveBeenCalledTimes(1)
  expect(http.upload.mock.calls[0][1].equals(before)).toBe(true)
  expect(ride.finishedTrainer).toBe(false)
})

it('stays disabled without the explicit gate, encryption or correct Ride domain', () => {
  expect(stravaConfig({ ...env, STRAVA_ENABLED: 'false' }).enabled).toBe(false)
  for (const key of Object.keys(env)) expect(stravaConfig({ ...env, [key]: '' }).enabled).toBe(false)
  expect(stravaConfig({ ...env, STRAVA_REDIRECT_URI: env.CORS_ORIGIN + '/?strava=callback' }).enabled).toBe(false)
  expect(stravaConfig(env).enabled).toBe(true)
})

it('rejects access to another rider’s sessions, unknown rides, legacy recordings and missing power', async () => {
  const { service, http, ride } = setup()
  const other = { auth0Id: 'other' }
  expect(await service.status(other)).toEqual({ enabled: true, connected: false })
  await expect(service.upload(other, rideId)).rejects.toThrow()
  await expect(service.uploadStatus(other, rideId)).rejects.toThrow()
  await expect(service.connectUrl(other, rideId)).rejects.toThrow()
  await expect(service.uploadStatus(user, 'other')).rejects.toThrow()
  ride.finishedTrainer = false
  await expect(service.connectUrl(user, rideId)).rejects.toThrow()
  ride.finishedTrainer = true
  ride.track.w.fill(-1)
  await expect(service.upload(user, rideId)).rejects.toThrow()
  expect(http.upload).not.toHaveBeenCalled()
})

it('consumes the challenge once and rejects missing scope, mismatch and expiry before exchanging', async () => {
  const { service, job, http, challenge } = setup()
  const dto = await challenge()
  await expect(service.exchange(user, { ...dto, state: 'wrong' })).rejects.toThrow()
  await expect(service.exchange(user, { ...dto, scope: 'read' })).rejects.toThrow()
  await expect(service.exchange(user, dto)).rejects.toThrow()
  const expired = await challenge()
  job.stateUntil = new Date(0)
  await expect(service.exchange(user, expired)).rejects.toThrow()
  expect(http.token).not.toHaveBeenCalled()
})

it('requires a valid OAuth athlete identifier and returns no credential or provider body', async () => {
  const { http, link, account } = setup()
  http.token.mockResolvedValueOnce({ ...credentials(), athlete: { id: 0 } })
  await expect(link()).rejects.toThrow('Strava unavailable')
  expect(http.deauthorize).toHaveBeenCalledTimes(1)
  expect(account.userId).toBeUndefined()
  const t = credentials()
  http.token.mockResolvedValueOnce(t)
  expect(await link()).toEqual({ enabled: true, connected: true })
  expect(account.accessToken === t.access_token || account.refreshToken === t.refresh_token).toBe(false)
})

it('accepts distinct athletes on separate RidePlanner accounts and keeps links private', async () => {
  const { service, ride, account, http, link } = setup()
  const other = { auth0Id: 'other' }
  await link()
  expect(account.athleteId).toBe('123')
  expect((await service.status(user)).connected).toBe(true)
  expect((await service.status(other)).connected).toBe(false)
  await service.disconnect(other)
  expect(http.deauthorize).not.toHaveBeenCalled()
  ride.userId = 'other-id'
  const { url } = await service.connectUrl(other, rideId)
  const state = new URL(url).searchParams.get('state')!
  http.token.mockResolvedValueOnce({ ...credentials(), athlete: { id: 321 } })
  await service.exchange(other, { rideId, state, code: 'synthetic', scope: 'activity:write' })
  expect(account.userId).toBe('other-id')
  expect(account.athleteId).toBe('321')
  expect((await service.status(other)).connected).toBe(true)
})

it('keeps a historical trainer ride, title and samples bound to its owner across reconnects', async () => {
  const { service, ride, http, link, route } = setup()
  ride.startedAt = new Date('2024-03-31T01:30:00Z')
  ride.routeId = 'saved-route'
  ride.achievements = { activityTitle: '  Côte\n4 × 6 min ', ascent: 15, completed: true, power: [] }
  const before = trainerFit(ride)
  const other = { auth0Id: 'different' }
  await expect(service.uploadStatus(other, rideId)).rejects.toThrow('Not Found')
  await expect(service.upload(other, rideId)).rejects.toThrow('Not Found')
  await link()
  await service.disconnect(user)
  await link()
  expect((await service.uploadStatus(user, rideId)).title).toBe('Côte 4 × 6 min')
  expect(http.upload).not.toHaveBeenCalled()
  http.upload.mockResolvedValue({ id: 345, activity_id: 678 })
  await Promise.all([service.upload(user, rideId, undefined, credit), service.upload(user, rideId, undefined, credit)])
  const [, fit, fields] = http.upload.mock.calls[0]
  expect(fields.name).toBe('Côte 4 × 6 min')
  expect(fields.description).toBe(credit)
  expect(fit.equals(before)).toBe(true)
  // 14-byte header, file_id definition (6 + 6 * 3), local id and the four preceding fields.
  expect(fit.readUInt32LE(14 + 24 + 1 + 1 + 2 + 2 + 4)).toBe(ride.startedAt.getTime() / 1000 - 631065600)
  expect(route).not.toHaveBeenCalled()
  expect(await service.upload(user, rideId)).toMatchObject({ phase: 'done', activityId: '678' })
  expect(http.upload).toHaveBeenCalledTimes(1)
})

it('uses only an owned saved route, falling back to the requested language for unnamed rides', async () => {
  const { ride, route, service, link, http } = setup()
  ride.routeId = 'route-1'
  route.mockResolvedValueOnce({ name: 'Col du Tourmalet' })
  expect((await service.uploadStatus(user, rideId)).title).toBe('Col du Tourmalet')
  expect(route).toHaveBeenCalledWith(expect.anything(), { select: { name: true }, where: { id: ride.routeId, userId: ride.userId } })
  expect((await service.uploadStatus(user, rideId, 'fr-FR')).title).toBe('Vélo en intérieur')
  expect((await service.uploadStatus(user, rideId, 'es')).title).toBe('Ciclismo de interior')
  expect((await service.uploadStatus(user, rideId)).title).toBe('Indoor cycling')
  await link()
  http.upload.mockResolvedValue({ id: 123 })
  await service.upload(user, rideId, 'fr')
  expect(http.upload.mock.calls[0][2].name).toBe('Vélo en intérieur')
})

it('sends one FIT from saved watts, omits HR and survives a lost poll, concurrent clicks and reload', async () => {
  const { service, http, ride, link } = setup()
  await link()
  const fit = trainerFit(ride)
  expect(fit.toString('ascii', 8, 12)).toBe('.FIT')
  expect(fit.readUInt32LE(4)).toBe(fit.length - 16)
  expect(fitCrc(fit)).toBe(0)
  delete ride.track.bpm
  expect(trainerFit(ride).equals(fit)).toBe(true)
  const id_str = '9223372036854775807'
  http.upload.mockResolvedValue({ id_str, activity_id: null })
  await Promise.all([service.upload(user, rideId, undefined, credit), service.upload(user, rideId, undefined, credit)])
  const [, bytes, fields] = http.upload.mock.calls[0]
  expect(bytes.equals(fit)).toBe(true)
  expect(fields).toMatchObject({ external_id: rideId, sport_type: 'VirtualRide', data_type: 'fit', trainer: '1' })
  http.uploadStatus
    .mockRejectedValueOnce(new Error('private'))
    .mockResolvedValueOnce({ id_str })
    .mockResolvedValueOnce({ id_str, activity_id: 987 })
  await expect(service.uploadStatus(user, rideId)).rejects.toThrow('Strava unavailable')
  expect(await service.uploadStatus(user, rideId)).toMatchObject({ phase: 'processing', activityId: null })
  expect(http.uploadStatus.mock.calls[0][1]).toBe(id_str)
  expect(await service.uploadStatus(user, rideId)).toMatchObject({ phase: 'done', activityId: '987' })
  expect((await service.upload(user, rideId)).phase).toBe('done')
  expect(http.upload).toHaveBeenCalledTimes(1)
})

it('allows retry after a clear rejection, refreshes on 401 and never retries a duplicate', async () => {
  const { service, http, link } = setup()
  await link()
  http.upload
    .mockRejectedValueOnce(new StravaHttpError(429))
    .mockRejectedValueOnce(new StravaHttpError(401))
    .mockResolvedValueOnce({ id: 123, error: 'duplicate of other activity' })
  expect((await service.upload(user, rideId, undefined, credit)).phase).toBe('failed')
  expect((await service.upload(user, rideId, undefined, credit)).phase).toBe('duplicate')
  expect((await service.upload(user, rideId, undefined, credit)).phase).toBe('duplicate')
  expect(http.upload).toHaveBeenCalledTimes(3)
  expect(http.upload.mock.calls.map(call => call[2].description)).toEqual([credit, credit, credit])
  expect(http.token).toHaveBeenCalledTimes(2)
})

it('never replays an ambiguous POST even when no upstream id was received', async () => {
  const { service, http, link } = setup()
  await link()
  http.upload.mockRejectedValueOnce(new Error('lost response'))
  expect((await service.upload(user, rideId)).phase).toBe('unknown')
  expect((await service.upload(user, rideId)).phase).toBe('unknown')
  expect(http.upload).toHaveBeenCalledTimes(1)
})

it('does not expose Strava error bodies', async () => {
  const mock = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('private response', { status: 400 }))
  try {
    await expect(new StravaHttp().token({})).rejects.toThrow(/^Strava HTTP 400$/)
  } finally {
    mock.mockRestore()
  }
})

it('allows reconnection and resumes the original job after a revoked grant', async () => {
  const { service, http, link, account } = setup()
  await link()
  http.upload.mockResolvedValueOnce({ id: 432 })
  await service.upload(user, rideId)
  account.expiresAt = '0'
  http.token.mockRejectedValueOnce(new StravaHttpError(400))
  await expect(service.uploadStatus(user, rideId)).rejects.toThrow('Strava unavailable')
  expect((await service.uploadStatus(user, rideId)).phase).toBe('processing')
  await link()
  http.uploadStatus.mockResolvedValueOnce({ id: 432, activity_id: 654 })
  expect((await service.uploadStatus(user, rideId)).activityId).toBe('654')
  expect(http.upload).toHaveBeenCalledTimes(1)
})

it('accepts a ride reference only and refuses an arbitrary FIT or an upstream job id', async () => {
  const pipe = new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true })
  const meta = { type: 'body' as const, metatype: StravaUploadDto }
  await expect(pipe.transform({ rideId }, meta)).resolves.toMatchObject({ rideId })
  await expect(pipe.transform({ rideId, fit: 'test' }, meta)).rejects.toThrow()
  await expect(pipe.transform({ rideId: '123' }, meta)).rejects.toThrow()
})

it('builds a multipart virtual ride and polls only the returned upload id', async () => {
  const mock = jest
    .spyOn(global, 'fetch')
    .mockResolvedValueOnce(Response.json({ id_str: '871', activity_id: null }))
    .mockResolvedValueOnce(Response.json({ id_str: '871', activity_id: 998 }))
  try {
    const http = new StravaHttp()
    const fit = trainerFit(setup().ride)
    const synthetic = credentials().access_token
    const accepted = await http.upload(synthetic, fit, {
      data_type: 'fit',
      sport_type: 'VirtualRide',
      trainer: '1',
      external_id: rideId,
      description: stravaDescription(),
    })
    expect(accepted.activity_id).toBeNull()
    const form = mock.mock.calls[0][1]?.body as FormData
    const file = form.get('file') as File
    expect(file.name).toBe(rideId + '.fit')
    expect(Buffer.from(await file.arrayBuffer()).equals(fit)).toBe(true)
    expect(form.getAll('description')).toEqual([credit])
    expect(form.has('device_name')).toBe(false)
    expect(form.get('sport_type')).toBe('VirtualRide')
    expect((await http.uploadStatus(synthetic, accepted.id_str!)).activity_id).toBe(998)
    expect(mock.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
      '/api/v3/uploads',
      '/api/v3/uploads/871',
    ])
  } finally {
    mock.mockRestore()
  }
})

it('links a new rider from settings without a ride, survives a replay and disconnects without uploading', async () => {
  const { service, job, http, ride, pending, settings, users } = setup()
  ride.finishedTrainer = false
  jest.spyOn(users, 'findByAuth0Id').mockResolvedValueOnce(null).mockResolvedValueOnce(null)
  expect(await service.status(user)).toEqual({
    enabled: true,
    connected: false,
  })
  expect(users.createOrUpdateFromAuth0).not.toHaveBeenCalled()
  const dto = await settings()
  expect(users.createOrUpdateFromAuth0).toHaveBeenCalledTimes(1)
  expect(pending.get('user-id')!.stateHash === dto.state).toBe(false)
  await expect(service.exchangeAccount({ auth0Id: 'other' }, dto)).rejects.toThrow()
  const results = await Promise.allSettled([service.exchangeAccount(user, dto), service.exchangeAccount(user, dto)])
  expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(1)
  expect((await service.status(user)).connected).toBe(true)
  expect(http.token).toHaveBeenCalledTimes(1)
  await service.disconnect(user)
  expect(http.deauthorize).toHaveBeenCalledTimes(1)
  expect((await service.status(user)).connected).toBe(false)
  await expect(service.exchangeAccount(user, dto)).rejects.toThrow()
  expect(job).toEqual({ phase: 'ready' })
  expect(http.upload).not.toHaveBeenCalled()
})

it('rejects expired, superseded, excess-scope and cross-purpose challenges without replacing a link', async () => {
  const { service, settings, challenge, pending, http, account } = setup()
  const stale = await settings()
  const expired = await settings()
  await expect(service.exchangeAccount(user, stale)).rejects.toThrow()
  pending.get('user-id')!.stateUntil = new Date(0)
  await expect(service.exchangeAccount(user, expired)).rejects.toThrow()
  for (const scope of ['read', 'activity:write,activity:read']) {
    await expect(service.exchangeAccount(user, { ...(await settings()), scope })).rejects.toThrow()
  }
  const dto = await settings()
  const savedRide = await challenge()
  await expect(service.exchangeAccount(user, savedRide)).rejects.toThrow()
  await expect(service.exchange(user, { ...dto, rideId })).rejects.toThrow()
  expect(http.token).not.toHaveBeenCalled()
  await service.exchange(user, savedRide)
  const before = account.accessToken
  await expect(service.exchangeAccount(user, dto)).rejects.toThrow()
  await expect(service.connectAccount(user)).rejects.toThrow()
  expect(account.accessToken === before).toBe(true)
  expect(http.token).toHaveBeenCalledTimes(1)
  expect(http.upload).not.toHaveBeenCalled()
})

it('requires a ride reference only on the ride exchange route', async () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  })
  const dto = { state: 'test', code: 'test', scope: 'activity:write' }
  for (const metatype of [StravaAccountExchangeDto, StravaExchangeDto]) {
    const meta = { type: 'body' as const, metatype }
    const settings = metatype === StravaAccountExchangeDto
    await expect(pipe.transform(settings ? dto : { ...dto, rideId }, meta)).resolves.toMatchObject(dto)
    await expect(pipe.transform(settings ? { ...dto, rideId } : dto, meta)).rejects.toThrow()
  }
})

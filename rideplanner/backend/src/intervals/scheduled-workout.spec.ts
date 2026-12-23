import { Repository } from 'typeorm'
import { seal } from '../strava/token-crypto'
import { IntervalsAccount } from './intervals-account.entity'
import { IntervalsHttp } from './intervals-http'
import { intervalsConfig, IntervalsService } from './intervals.service'
import { scheduledWorkout } from './scheduled-workout'

const date = new Date().toISOString().slice(0, 10)
const event = {
  id: 8,
  type: 'Ride',
  category: 'WORKOUT',
  start_date_local: date + 'T00:01:00',
  name: 'Climbs',
  workout_doc: {
    target: 'POWER',
    ftp: 250,
    steps: [
      { duration: 60, warmup: true, ramp: true, _power: { start: 100, end: 160, value: 130 }, cadence: { value: 85 } },
      {
        reps: 2,
        steps: [
          { duration: 30, power: { value: 120, units: '%ftp' } },
          { duration: 60, _power: { value: 100 } },
        ],
      },
    ],
  },
}

it('uses the earliest unpaired cycling workout on the exact local date then lowest id', () => {
  const result = scheduledWorkout(
    [
      { ...event, id: 1, start_date_local: date + 'T23:59:00' },
      { ...event, id: 9 },
      event,
      { ...event, id: 2, start_date_local: '1999-12-31T23:59:00' },
      { ...event, id: 3, type: 'Run' },
      { ...event, id: 4, category: 'NOTE' },
      { ...event, id: 5, paired_activity_id: 'a' },
      { ...event, id: 6, completed: true },
    ],
    date,
  )
  expect(result?.workout).toMatchObject({ id: 'icu-8', totalSeconds: 240, source: 'intervals-doc' })
  expect(result?.workout?.steps.map(s => s.wattsStart)).toEqual([100, 300, 100, 300, 100])
  expect(result?.workout?.steps[0]).toMatchObject({ wattsEnd: 160, cadence: { low: 85, high: 85 } })
  expect(result?.workout?.steps[4].rep).toEqual({ n: 2, of: 2 })
  expect(scheduledWorkout([event], date, [{ paired_event_id: 8 }])).toBeNull()
  expect(scheduledWorkout([{ ...event, type: 'Swim' }], date)).toBeNull()
})

it.each([null, { steps: [...event.workout_doc.steps, { duration: 60 }] }, { steps: [{ reps: 100000, steps: [] }] }])(
  'never launches partial or missing steps',
  workout_doc => {
    expect(scheduledWorkout([{ ...event, workout_doc }], date)).toMatchObject({ name: 'Climbs', workout: null })
  },
)

function setup(calendarRead = true, connected = true) {
  const key = Buffer.alloc(32)
  const row = {
    calendarRead,
    athleteId: connected ? 'i123' : null,
    accessToken: seal(key, 'synthetic'),
    personal: false,
  }
  const repo = {
    findOne: async () => row,
    findOneBy: async () => row,
    upsert: async () => ({}),
    update: async (_where: unknown, fields: object) => {
      Object.assign(row, fields)
      return { affected: 1 }
    },
  } as unknown as Repository<IntervalsAccount>
  const config = {
    key,
    owner: undefined,
    oauth: { clientId: 'demo', secret: 'demo', redirect: 'https://example.org/ride/intervals-callback' },
  }
  const http = new IntervalsHttp()
  const service = new IntervalsService(repo, config, http)
  const context = () => service.context('user', date, 'today', '28', true)
  return { service, context, repo, http }
}
afterEach(() => jest.restoreAllMocks())

it('only reads the selected day, even without activity or wellness data', async () => {
  const fetcher = jest
    .spyOn(global, 'fetch')
    .mockImplementation(async url =>
      String(url).includes('/events?') ? Response.json([event]) : new Response(null, { status: 503 }),
    )
  expect(await setup().context()).toMatchObject({
    scheduled: { name: 'Climbs' },
    activitiesAvailable: false,
    wellnessAvailable: false,
  })
  expect(fetcher).toHaveBeenCalledWith(
    'https://intervals.icu/api/v1/athlete/i123/events?oldest=' +
      date +
      '&newest=' +
      date +
      '&category=WORKOUT&resolve=true',
    expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer synthetic' }) }),
  )
  expect(fetcher.mock.calls.every(([, init]) => !init?.method || init.method === 'GET')).toBe(true)
})

it('skips disabled, disconnected, legacy and non-Coach calendar reads', async () => {
  const fetcher = jest.spyOn(global, 'fetch').mockImplementation(async () => Response.json([]))
  const { service, repo, http } = setup()
  expect(await new IntervalsService(repo, null, http).context('user', date)).toEqual({
    enabled: false,
    connected: false,
  })
  expect(await setup(false, false).context()).toEqual({ enabled: true, connected: false })
  expect(fetcher).not.toHaveBeenCalled()
  await setup(false).context()
  await service.context('user', date)
  await service.context('user', date, 'history', '28', true)
  expect(fetcher.mock.calls.some(([url]) => String(url).includes('/events'))).toBe(false)
})

it.each([
  [403, 'reconnect'],
  [503, 'offline'],
] as const)('keeps readiness on calendar error %i', async (status, calendarState) => {
  jest
    .spyOn(global, 'fetch')
    .mockImplementation(async url =>
      String(url).includes('/events?') ? new Response(null, { status }) : Response.json([]),
    )
  expect(await setup().context()).toMatchObject({
    calendarState,
    scheduled: null,
    wellnessAvailable: true,
    activitiesAvailable: true,
  })
})

it.each([
  [false, true, false],
  [true, false, false],
  [true, true, true],
])('requires opt-in %s and scope %s', async (read, grant, expected) => {
  const { service } = setup(false, false)
  const query = new URL((await service.connect('user', false, read)).url).searchParams
  expect(query.get('scope')).toBe('ACTIVITY:READ,WELLNESS:READ' + (read ? ',CALENDAR:READ' : ''))
  jest
    .spyOn(global, 'fetch')
    .mockImplementation(async () =>
      Response.json({
        athlete: { id: 'i123' },
        access_token: 'synthetic',
        scope: 'ACTIVITY:READ,WELLNESS:READ' + (grant ? ',CALENDAR:READ' : ''),
      }),
    )
  expect(await service.exchange('user', 'code', query.get('state')!)).toMatchObject({ calendarRead: expected })
})


it.each([true, false])('requests one calendar scope for export, respecting Coach opt-in %s', async read => {
  const { service } = setup(false, false)
  const query = new URL((await service.connect('user', true, read)).url).searchParams
  expect(query.get('scope')).toBe('ACTIVITY:READ,WELLNESS:READ,CALENDAR:WRITE')
  jest.spyOn(global, 'fetch').mockImplementation(async () => Response.json({
    athlete: { id: 'i123' }, access_token: 'synthetic', scope: query.get('scope'),
  }))
  expect(await service.exchange('user', 'code', query.get('state')!)).toMatchObject({ calendarRead: read })
})

it('only enables OAuth when the registered Ride origin is allowed', () => {
  const origin = 'https://ride.rideplanner.app'
  const env = {
    INTERVALS_ENABLED: 'true', INTERVALS_TOKEN_KEY: Buffer.alloc(32).toString('base64'),
    INTERVALS_CLIENT_ID: 'fixture', INTERVALS_CLIENT_SECRET: 'fixture',
    INTERVALS_REDIRECT_URI: origin + '/ride/intervals-callback',
  }
  expect(intervalsConfig(env)).toBeNull()
  expect(intervalsConfig({ ...env, CORS_ORIGIN: origin })?.oauth?.redirect).toBe(env.INTERVALS_REDIRECT_URI)
})

it('refuses a missing wellness grant and revokes the incomplete token', async () => {
  const { service } = setup(false, false)
  const query = new URL((await service.connect('user')).url).searchParams
  const calls = jest.spyOn(global, 'fetch').mockImplementation(async () => Response.json({
    athlete: { id: 'i123' }, access_token: 'synthetic', scope: 'ACTIVITY:READ',
  }))
  await expect(service.exchange('user', 'code', query.get('state')!)).rejects.toThrow('permissions required')
  expect(calls).toHaveBeenLastCalledWith('https://intervals.icu/api/v1/disconnect-app', expect.objectContaining({ method: 'DELETE' }))
  expect(await service.status('user')).toMatchObject({ connected: false })
})

it.each(['ACTIVITY:WRITE,WELLNESS:READ', 'ACTIVITY:READ WELLNESS:WRITE', 'WELLNESS:WRITE,ACTIVITY:WRITE'])(
  'accepts implied read access for %s without requesting write or enabling the calendar',
  async scope => {
    const { service } = setup(false, false)
    const query = new URL((await service.connect('user')).url).searchParams
    expect(query.get('scope')).toBe('ACTIVITY:READ,WELLNESS:READ')
    const calls = jest.spyOn(global, 'fetch').mockImplementation(async (_url, init) => {
      const body = init?.body as URLSearchParams
      expect(body.get('redirect_uri')).toBe(query.get('redirect_uri'))
      return Response.json({ athlete: { id: 'i123' }, access_token: 'synthetic', scope })
    })
    await expect(service.exchange('user', 'code', query.get('state')!)).resolves.toMatchObject({
      connected: true, calendarRead: false,
    })
    expect(calls).toHaveBeenCalledTimes(1)
  },
)

it.each([[400, 400], [401, 403], [403, 403], [500, 502]])(
  'distinguishes upstream %s at the exchange without exposing provider data',
  async (upstream, status) => {
    const { service } = setup(false, false)
    const query = new URL((await service.connect('user')).url).searchParams
    jest.spyOn(global, 'fetch').mockResolvedValueOnce(new Response('private response', { status: upstream }))
    await expect(service.exchange('user', 'code', query.get('state')!)).rejects.toMatchObject({
      status, message: expect.not.stringContaining('private response'),
    })
    expect(await service.status('user')).toMatchObject({ connected: false })
  },
)

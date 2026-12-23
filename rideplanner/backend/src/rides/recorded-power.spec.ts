import { In } from 'typeorm'
import { RidesService } from './rides.service'
import { recordedPower } from './recorded-power'
import type { Ride } from './entities/ride.entity'

const row = {
  id: 'id', userId: 'owner', clientId: 'ride-1700000000000-a1b2c', routeKey: '300:15000:xyv4',
  startedAt: new Date(1700000000000), createdAt: new Date(1700000010000),
  movingS: 2, distanceM: 9, finishedTrainer: false,
  track: { t: [0, 1, 2], ts: [0, 1, 8], d: [0, 4, 9], speed: [4, 4, 5], w: [-1, 0, 180], rpm: [-1, -1, -1] },
} as Ride

it('checks native sensor records without inferring eligibility from summary power, dates or route alone', () => {
  expect(recordedPower(row)).toBe('measured')
  expect(recordedPower({ ...row, track: { ...row.track, w: [-1, 0, -1] } })).toBe('missing')
  for (const changes of [{ clientId: 'icu:1' }, { clientId: row.clientId + '-restored' }, { routeKey: 'demo' },
    { createdAt: new Date('2026-12-23') }, { startedAt: new Date(1700000001000) }, { movingS: 0 },
    { track: { ...row.track, ts: [0, 2, 1] } }, { track: { ...row.track, w: [100] } },
    { track: { ...row.track, t: [0, 0, 9] } }, { track: { ...row.track, w: [0, 0, NaN] } }]) {
    expect(recordedPower({ ...row, ...changes })).toBe('unverified')
  }
})

it('returns the measured flag only for the scoped account, without returning tracks or changing the marker', async () => {
  const { track, ...summary } = row
  const find = jest.fn().mockResolvedValueOnce([summary]).mockResolvedValueOnce([{ id: row.id, track }])
  const users = { createOrUpdateFromAuth0: async () => ({ id: row.userId }) }
  const service = new RidesService({ find } as never, {} as never, users as never, { find: async () => [] } as never)
  const [result] = await service.recent({ auth0Id: 'subject' }, '2023-11-16T00:00:00.000Z')
  for (const [query] of find.mock.calls) expect(query.where.userId).toBe('owner')
  expect(result).toMatchObject({ legacyPower: 'measured', finishedTrainer: false })
  expect(result).not.toHaveProperty('track')
  expect(result).not.toHaveProperty('userId')
})

it('marks only completed or duplicate exports for rides in the account history', async () => {
  const rows = [row, { ...row, id: 'other', clientId: 'other-ride' }].map(ride => ({ ...ride, finishedTrainer: true }))
  const uploads = { find: jest.fn().mockResolvedValue([{ rideId: row.id }]) }
  const users = { createOrUpdateFromAuth0: async () => ({ id: row.userId }) }
  const service = new RidesService({ find: async () => rows } as never, {} as never, users as never, uploads as never)
  const results = await service.recent({ auth0Id: 'subject' }, '2023-11-16T00:00:00.000Z')
  expect(uploads.find).toHaveBeenCalledWith({
    select: { rideId: true },
    where: { rideId: In([row.id, 'other']), phase: In(['done', 'duplicate']) },
  })
  expect(results[0].stravaExported).toBe(true)
  expect(results[1].stravaExported).toBeUndefined()
})

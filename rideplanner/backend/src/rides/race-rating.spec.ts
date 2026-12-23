import 'reflect-metadata'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { RaceRatingDto } from './dto/race-rating.dto'
import { RidesService } from './rides.service'

const now = Date.now()
const effort = (i: number) => ({ at: now - 10000 + i, watts: 135, estimate: 125, seconds: 900 })

describe('account race rating', () => {
  it('validates summaries and rejects oversize uploads and unrelated rider data', async () => {
    const errors = (efforts: unknown[]) => validate(plainToInstance(RaceRatingDto, { efforts }),
      { whitelist: true, forbidNonWhitelisted: true })
    expect(await errors([effort(1)])).toHaveLength(0)
    expect(await errors([{ ...effort(1), watts: -4 }])).not.toHaveLength(0)
    expect(await errors([{ ...effort(1), userId: 'other' }])).not.toHaveLength(0)
    expect(await errors(Array(9).fill(effort(1)))).not.toHaveLength(0)
  })

  it('merges offline races, ignores duplicates and only updates this rider’s efforts', async () => {
    const manager = {
      query: jest.fn(),
      findOneBy: jest.fn().mockResolvedValue({ userId: 'me', saveHr: true, raceEfforts: [effort(9), effort(8)] }),
      save: jest.fn(),
    }
    const settings = { manager: { transaction: (run: (m: typeof manager) => unknown) => run(manager) } }
    const users = { createOrUpdateFromAuth0: async () => ({ id: 'me' }) }
    const service = new RidesService(null!, settings as never, users as never, null!)
    const result = await service.syncRating({ auth0Id: 'subject' }, { efforts: Array.from({ length: 8 }, (_, i) => effort(i + 1)) })
    expect(result.efforts).toEqual(Array.from({ length: 8 }, (_, i) => effort(i + 2)))
    expect(manager.findOneBy).toHaveBeenCalledWith(expect.anything(), { userId: 'me' })
    expect(manager.save).toHaveBeenCalledWith(expect.anything(), { userId: 'me', raceEfforts: result.efforts })
  })
})

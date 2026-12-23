import { expect, it } from 'vitest'
import { restoredRide } from './device-history'

it('restores a fresh local record without trusting backup ownership or sync fields', () => {
  const sample = { ts: 1, mt: 1, dist: 0, lat: 1, lon: 2, ele: 3, speed: 4 }
  const input = { id: 'existing', owner: 'bob', accountId: 'original', upload: 'queued',
    routeKey: 'test', startedAt: 123, samples: [sample, sample] }
  const ride = restoredRide(input, 'alice')
  expect(ride.id).not.toEqual(input.id)
  expect(ride.owner).toBe('alice')
  expect(ride.coach?.owner).toBe('alice')
  expect(ride.upload).toBeUndefined()
  expect(ride.accountId).toBeUndefined()
  expect(() => restoredRide({ ...input, samples: [{}, {}] }, 'alice')).toThrow()
})

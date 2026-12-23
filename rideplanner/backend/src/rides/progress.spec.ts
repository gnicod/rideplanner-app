import 'reflect-metadata'
import { validate } from 'class-validator'
import { RaceStageDto } from '../races/dto/race.dto'
import { checkProgress } from './dto/progress.dto'

it('accepts built-in courses and UUIDs but rejects arbitrary paths', async () => {
  const stage = new RaceStageDto()
  Object.assign(stage, { name: 'Course', distanceM: 1, profile: [[0, 0], [1, 0]] })
  for (const routeId of ['world-japan-signature', 'tour-gardena', 'ada1ffc0-46c8-4ff7-afaa-3868a7a5e04d']) {
    stage.routeId = routeId
    expect(await validate(stage)).toHaveLength(0)
  }
  stage.routeId = 'world-../other'
  expect(await validate(stage)).toHaveLength(1)
})
it('accepts only scoped progress fields and bounded photos', () => {
  checkProgress('progress', { 'road-replay:v1/1/jura/hill/-1/-2': '[0,1]', 'passport:jersey:v1': 'jura' })
  expect(() => checkProgress('progress', { 'finish:another': 'ice' })).toThrow()
  expect(() => checkProgress('photos', { 'jura/haven': 'not an image' })).toThrow()
  expect(() => checkProgress('progress', { token: 'private' })).toThrow()
})

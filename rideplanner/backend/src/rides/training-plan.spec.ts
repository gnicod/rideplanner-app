import 'reflect-metadata'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { TrainingPlanDto } from './dto/training-plan.dto'

it('accepts weight loss plans and rejects unknown goals', async () => {
  const errors = (goal: string) => validate(plainToInstance(TrainingPlanDto, {
    goal, minutes: 45, rides: 3, days: [0, 2, 4], startsOn: '2026-12-21',
  }))
  expect(await errors('weightLoss')).toHaveLength(0)
  expect(await errors('unknown')).toMatchObject([{ property: 'goal' }])
})

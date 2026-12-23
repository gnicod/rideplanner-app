import { Process, Processor } from '@nestjs/bull'
import type { Job } from 'bull'
import { LoopPlannerService, PlanResult } from './loop-planner.service'
import { SAY_THE_RIDE_QUEUE } from './say-the-ride.config'
import { PLAN_JOB, PlanJobData } from './say-the-ride.service'

/**
 * One plan at a time per backend pod. A plan routes up to BROUTER_BATCH_CONCURRENCY
 * candidates at once on brouter-batch, and BatchRouterService holds that cap across jobs
 * (a finished plan's calls still in flight count), so a second pod is the only way to go
 * over it: keep replicas x concurrency under brouter-batch's maxthreads
 */
@Processor(SAY_THE_RIDE_QUEUE)
export class SayTheRideProcessor {
  constructor(private readonly planner: LoopPlannerService) {}

  @Process({ name: PLAN_JOB, concurrency: 1 })
  async handle(job: Job<PlanJobData>): Promise<PlanResult> {
    return this.planner.plan(
      job.data.sentence,
      job.data.start,
      () => job.update({ ...job.data, sentence: '' }),
      (progress) => job.progress(progress),
    )
  }
}

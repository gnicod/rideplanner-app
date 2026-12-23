import { InjectQueue } from '@nestjs/bull'
import { Injectable, NotFoundException } from '@nestjs/common'
import type { JobOptions, Queue } from 'bull'
import type { Coordinate } from '../shared/types'
import { DailyCaps, userKeyOf } from './daily-caps'
import type { PlanProgress, PlanResult } from './loop-planner.service'
import { SAY_THE_RIDE_QUEUE } from './say-the-ride.config'
import { SayTheRideErrorCode } from './say-the-ride-error'

export const PLAN_JOB = 'plan'

export interface PlanJobData {
  /** Hashed Auth0 subject: only the rider who asked can read the job */
  userKey: string
  /** Emptied as soon as the model has read it (see LoopPlannerService.plan) */
  sentence: string
  start: Coordinate
}

/**
 * Jobs and results sit in the shared Redis (128 MiB limit, k8s/redis.yaml), so few and
 * short-lived. One try: a retry would spend a second model call on the rider's sentence
 */
export const PLAN_JOB_OPTIONS: JobOptions = {
  attempts: 1,
  timeout: 150_000,
  removeOnComplete: { age: 3600, count: 20 },
  removeOnFail: { age: 3600, count: 50 },
}

export type PlanState = 'queued' | 'running' | 'done' | 'failed'

export interface PlanStatus {
  jobId: string
  state: PlanState
  /** Running jobs: reading the sentence, or routing (loops tried, distinct loops on target so far) */
  progress?: PlanProgress
  result?: PlanResult
  /** Failed jobs: a machine code only, never the model's or BRouter's text */
  error?: SayTheRideErrorCode | 'FAILED'
}

const KNOWN_FAILURES: SayTheRideErrorCode[] = ['MODEL_UNAVAILABLE', 'MODEL_UNREADABLE', 'ROUTER_UNAVAILABLE']

/** Only the shape the processor writes (Bull's default progress is the number 0) */
function progressOf(value: unknown): PlanProgress | null {
  if (!value || typeof value !== 'object') return null
  const p = value as Record<string, unknown>
  if (p.stage === 'reading') return { stage: 'reading' }
  const count = (n: unknown) => (typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : null)
  const tried = count(p.tried)
  const onTarget = count(p.onTarget)
  if (p.stage === 'routing' && tried !== null && onTarget !== null) return { stage: 'routing', tried, onTarget }
  return null
}

function stateOf(bullState: string): PlanState {
  if (bullState === 'active') return 'running'
  if (bullState === 'completed') return 'done'
  if (bullState === 'failed') return 'failed'
  return 'queued'
}

@Injectable()
export class SayTheRideService {
  constructor(
    @InjectQueue(SAY_THE_RIDE_QUEUE) private readonly queue: Queue<PlanJobData>,
    private readonly caps: DailyCaps,
  ) {}

  /** Counts against today's caps first (throws USER_/GLOBAL_DAILY_LIMIT), then queues */
  async submit(auth0Id: string, sentence: string, start: Coordinate) {
    const userKey = userKeyOf(auth0Id)
    const usage = await this.caps.consume(userKey)
    const job = await this.queue.add(PLAN_JOB, { userKey, sentence, start }, PLAN_JOB_OPTIONS)
    return { jobId: String(job.id), usedToday: usage.usedToday, dailyLimit: usage.limit }
  }

  /** Someone else's job and a missing one look the same: 404 */
  async status(auth0Id: string, jobId: string): Promise<PlanStatus> {
    const job = /^\d{1,15}$/.test(jobId) ? await this.queue.getJob(jobId) : null
    if (!job || job.data?.userKey !== userKeyOf(auth0Id)) throw new NotFoundException()
    const state = stateOf(await job.getState())
    const status: PlanStatus = { jobId, state }
    if (state === 'running') {
      const progress = progressOf(job.progress())
      if (progress) status.progress = progress
    }
    if (state === 'done') status.result = job.returnvalue as PlanResult
    if (state === 'failed') {
      const code = (job.failedReason ?? '').split(':')[0] as SayTheRideErrorCode
      status.error = KNOWN_FAILURES.includes(code) ? code : 'FAILED'
    }
    return status
  }
}

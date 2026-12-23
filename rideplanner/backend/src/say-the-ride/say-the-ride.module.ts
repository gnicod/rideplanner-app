import { BullModule } from '@nestjs/bull'
import { DynamicModule, Logger, Module } from '@nestjs/common'
import { Redis } from 'ioredis'
import { curatedDetail, loadCuratedCols } from '../cols/col-data'
import { BatchRouterService } from './batch-router.service'
import { CAPS_REDIS, DailyCaps, RedisCapsStore } from './daily-caps'
import { IntentParserService } from './intent-parser.service'
import { DEFAULT_BUILD_OPTIONS } from './loop-builder'
import { LoopPlannerService, SAY_THE_RIDE_BUILD_OPTIONS, SAY_THE_RIDE_COLS } from './loop-planner.service'
import {
  SayTheRideController,
  SayTheRideDisabledController,
  SayTheRideStatusController,
} from './say-the-ride.controller'
import { SAY_THE_RIDE_CONFIG, SAY_THE_RIDE_QUEUE, sayTheRideConfig } from './say-the-ride.config'
import { SayTheRideProcessor } from './say-the-ride.processor'
import { SayTheRideService } from './say-the-ride.service'

/**
 * Everything that needs only the config, the caps store, the queue and the cols (the spec
 * wires them)
 */
export const SAY_THE_RIDE_SERVICES = [
  DailyCaps,
  IntentParserService,
  BatchRouterService,
  LoopPlannerService,
  SayTheRideService,
  SayTheRideProcessor,
]

/**
 * "Say the ride" (R41 beta). Off: only a 404 controller, no Bull queue, no Redis client, no
 * model or batch BRouter call, so a deploy with the flag off changes nothing at runtime.
 * On: login-only endpoint -> daily caps (Redis) -> Bull queue -> model parses the sentence
 * -> brouter-batch routes the loops
 */
@Module({})
export class SayTheRideModule {
  static register(env: NodeJS.ProcessEnv = process.env): DynamicModule {
    const config = sayTheRideConfig(env)
    const logger = new Logger('SayTheRide')
    if (!config.enabled) {
      // Quiet when simply not switched on; a warning when switched on but missing a piece
      if (env.SAY_THE_RIDE_ENABLED?.trim().toLowerCase() === 'true') logger.warn(`Off: ${config.disabledReason}`)
      return { module: SayTheRideModule, controllers: [SayTheRideDisabledController] }
    }
    logger.log(
      `On: model ${config.model}, ${config.userDailyLimit}/day per user, ${config.globalDailyLimit}/day in total, ` +
        `${config.batchConcurrency} batch routes at a time`,
    )

    const redisUrl = env.REDIS_URL || 'redis://localhost:6379'
    return {
      module: SayTheRideModule,
      imports: [
        BullModule.forRoot({ url: redisUrl, prefix: 'bull' }),
        BullModule.registerQueue({ name: SAY_THE_RIDE_QUEUE }),
      ],
      // Status first: Express matches in registration order, and it must not reach the login guard
      controllers: [SayTheRideStatusController, SayTheRideController],
      providers: [
        { provide: SAY_THE_RIDE_CONFIG, useValue: config },
        // The curated cols with their sides, read once (the asked cols and every receipt's side lines)
        { provide: SAY_THE_RIDE_COLS, useFactory: () => loadCuratedCols().map(curatedDetail) },
        // As many calls in flight as the batch router lets through
        {
          provide: SAY_THE_RIDE_BUILD_OPTIONS,
          useValue: { ...DEFAULT_BUILD_OPTIONS, concurrency: config.batchConcurrency },
        },
        {
          provide: CAPS_REDIS,
          useFactory: () => new RedisCapsStore(new Redis(redisUrl, { maxRetriesPerRequest: 1 })),
        },
        ...SAY_THE_RIDE_SERVICES,
      ],
    }
  }
}

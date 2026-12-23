import { BullModule } from '@nestjs/bull'
import { Module } from '@nestjs/common'
import { Redis } from 'ioredis'
import { RoutesModule } from '../routes/routes.module'
import { WorldCellsController } from './world-cells.controller'
import { WorldCellsService } from './world-cells.service'
import { WORLD_BAKE_QUEUE, WORLD_CELLS_REDIS } from './world-cells.constants'

/** Bull's connection from REDIS_URL (the module cannot call BullModule.forRoot twice) */
export function bullRedis(url = process.env.REDIS_URL || 'redis://localhost:6379') {
  const u = new URL(url)
  return {
    host: u.hostname,
    port: Number(u.port) || 6379,
    ...(u.password ? { password: decodeURIComponent(u.password) } : {}),
    ...(u.pathname.length > 1 ? { db: Number(u.pathname.slice(1)) || 0 } : {}),
  }
}

/**
 * World v2 baked cells (J15): enqueue a corridor bake, report it, serve the blobs. The baking
 * runs in the world-bake worker (a separate Deployment, tools/world-v2-bake/worker.ts) that
 * consumes the same queue, so the API pods hold no processor: with no worker, a job reads as
 * failed "no bake worker" (status), never as stuck
 */
@Module({
  imports: [
    BullModule.registerQueueAsync({
      name: WORLD_BAKE_QUEUE,
      // A factory: REDIS_URL is read after ConfigModule has loaded .env
      useFactory: () => ({ prefix: 'bull', redis: bullRedis() }),
    }),
    RoutesModule,
  ],
  controllers: [WorldCellsController],
  providers: [
    {
      provide: WORLD_CELLS_REDIS,
      useFactory: () => {
        const r = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', { maxRetriesPerRequest: 2 })
        r.on('error', () => undefined)
        return r
      },
    },
    WorldCellsService,
  ],
})
export class WorldCellsModule {}

import { Module } from '@nestjs/common'
import { WorldTintController } from './world-tint.controller'
import { WorldTintService } from './world-tint.service'

// ThrottlerGuard reads the global throttler options registered by RoutingModule
@Module({
  controllers: [WorldTintController],
  providers: [WorldTintService],
})
export class WorldTintModule {}

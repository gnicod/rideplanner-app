import { Module } from '@nestjs/common'
import { LandcoverController } from './landcover.controller'
import { LandcoverService } from './landcover.service'

// ThrottlerGuard reads the global throttler options registered by RoutingModule
@Module({
  controllers: [LandcoverController],
  providers: [LandcoverService],
})
export class LandcoverModule {}

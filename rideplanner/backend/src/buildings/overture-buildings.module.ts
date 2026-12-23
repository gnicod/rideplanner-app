import { Module } from '@nestjs/common'
import { OvertureBuildingsController } from './overture-buildings.controller'
import { OvertureBuildingsService } from './overture-buildings.service'

// ThrottlerGuard reads the global throttler options registered by RoutingModule
@Module({
  controllers: [OvertureBuildingsController],
  providers: [OvertureBuildingsService],
})
export class OvertureBuildingsModule {}

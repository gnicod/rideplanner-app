import { Module } from '@nestjs/common'
import { CropsController } from './crops.controller'
import { CropsService } from './crops.service'

// ThrottlerGuard reads the global throttler options registered by RoutingModule
@Module({
  controllers: [CropsController],
  providers: [CropsService],
})
export class CropsModule {}

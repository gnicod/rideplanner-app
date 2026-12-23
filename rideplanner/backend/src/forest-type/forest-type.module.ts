import { Module } from '@nestjs/common'
import { ForestTypeController } from './forest-type.controller'
import { ForestTypeService } from './forest-type.service'

// ThrottlerGuard reads the global throttler options registered by RoutingModule
@Module({
  controllers: [ForestTypeController],
  providers: [ForestTypeService],
})
export class ForestTypeModule {}

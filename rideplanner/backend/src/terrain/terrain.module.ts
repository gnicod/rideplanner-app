import { Module } from '@nestjs/common'
import { TerrainController } from './terrain.controller'
import { TerrainService } from './terrain.service'

// ThrottlerGuard reads the global throttler options registered by RoutingModule
@Module({
  controllers: [TerrainController],
  providers: [TerrainService],
})
export class TerrainModule {}

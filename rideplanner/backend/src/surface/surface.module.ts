import { Module } from '@nestjs/common'
import { SurfaceController } from './surface.controller'
import { SurfaceService } from './surface.service'

// ThrottlerGuard reads the global throttler options registered by RoutingModule
@Module({
  controllers: [SurfaceController],
  providers: [SurfaceService],
})
export class SurfaceModule {}

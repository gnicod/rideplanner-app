import { Module } from '@nestjs/common'
import { ThrottlerModule } from '@nestjs/throttler'
import { RoutingController } from './routing.controller'
import { RoutingService } from './routing.service'
import { BRouterProvider } from './providers/brouter.provider'
import { OSRMProvider } from './providers/osrm.provider'
import { ValhallaProvider } from './providers/valhalla.provider'
import { ElevationService } from './providers/elevation.service'
import { NoGoZonesModule } from '../no-go-zones/no-go-zones.module'
import { routingThrottlerModuleOptions } from './routing-throttle.config'

@Module({
  imports: [
    NoGoZonesModule,
    // Factory so env overrides (and REDIS_URL) are read after ConfigModule has loaded .env
    ThrottlerModule.forRootAsync({ useFactory: () => routingThrottlerModuleOptions() }),
  ],
  controllers: [RoutingController],
  providers: [RoutingService, BRouterProvider, OSRMProvider, ValhallaProvider, ElevationService],
  exports: [RoutingService],
})
export class RoutingModule {}

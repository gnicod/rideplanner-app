import { Module } from '@nestjs/common'
import { WorldWeatherController } from './world-weather.controller'
import { WorldWeatherService } from './world-weather.service'

// ThrottlerGuard reads the global throttler options registered by RoutingModule
@Module({
  controllers: [WorldWeatherController],
  providers: [WorldWeatherService],
})
export class WorldWeatherModule {}

import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { User } from '../users/entities/user.entity'
import { Route } from '../routes/entities/route.entity'
import { Ride } from '../rides/entities/ride.entity'
import { Race } from '../races/entities/race.entity'
import { PresenceModule } from '../presence/presence.module'
import { MetricsController } from './metrics.controller'
import { MetricsService } from './metrics.service'

@Module({
  imports: [TypeOrmModule.forFeature([User, Route, Ride, Race]), PresenceModule],
  controllers: [MetricsController],
  providers: [MetricsService],
})
export class MetricsModule {}

import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { Ride } from './entities/ride.entity'
import { StravaUpload } from '../strava/entities/strava-upload.entity'
import { RideSettings } from './entities/ride-settings.entity'
import { RidesService } from './rides.service'
import { RidesController } from './rides.controller'
import { UsersModule } from '../users/users.module'

@Module({
  imports: [TypeOrmModule.forFeature([Ride, RideSettings, StravaUpload]), UsersModule],
  controllers: [RidesController],
  providers: [RidesService],
})
export class RidesModule {}

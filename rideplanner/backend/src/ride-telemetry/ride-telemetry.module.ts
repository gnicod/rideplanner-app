import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { RideTelemetryBatch } from './entities/ride-telemetry-batch.entity'
import { RideTelemetryService } from './ride-telemetry.service'
import { RideTelemetryController, TelemetryBodyGuard } from './ride-telemetry.controller'

@Module({
  imports: [TypeOrmModule.forFeature([RideTelemetryBatch])],
  controllers: [RideTelemetryController],
  providers: [RideTelemetryService, TelemetryBodyGuard],
})
export class RideTelemetryModule {}

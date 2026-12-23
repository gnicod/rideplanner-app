import { Module } from '@nestjs/common'
import { CheckEventsController } from './check-events.controller'
import { CheckEventsService } from './check-events.service'

// The throttler counter store and limits come from the global ThrottlerModule (RoutingModule)
@Module({
  controllers: [CheckEventsController],
  providers: [CheckEventsService],
})
export class CheckEventsModule {}

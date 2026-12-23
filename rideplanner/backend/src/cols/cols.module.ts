import { Module } from '@nestjs/common'
import { ColsController } from './cols.controller'
import { ColsService, CURATED_COLS } from './cols.service'
import { ColDemandService } from './col-demand.service'
import { COLS_THROTTLER_OPTIONS, colsThrottlerOptions } from './cols-throttle'
import { loadCuratedCols } from './col-data'

// The throttler counter store comes from the global ThrottlerModule (RoutingModule)
@Module({
  controllers: [ColsController],
  providers: [
    ColsService,
    ColDemandService,
    { provide: CURATED_COLS, useFactory: () => loadCuratedCols() },
    // Factory so env overrides are read after ConfigModule has loaded .env
    { provide: COLS_THROTTLER_OPTIONS, useFactory: () => colsThrottlerOptions() },
  ],
})
export class ColsModule {}

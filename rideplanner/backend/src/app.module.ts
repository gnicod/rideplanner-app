import { OAuthController } from './mcp/oauth.controller'
import { McpController } from './mcp/mcp.controller'
import { CompanionTickets } from './companion-account'
import { Module } from '@nestjs/common'
import { HostedGuard } from './auth/guards/hosted.guard'
import { APP_FILTER, APP_GUARD } from '@nestjs/core'
import { ConfigModule } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'
import { SentryModule, SentryGlobalFilter } from '@sentry/nestjs/setup'
import { databaseConfig } from './config/database.config'
import { AuthModule } from './auth/auth.module'
import { UsersModule } from './users/users.module'
import { RoutingModule } from './routing/routing.module'
import { RoutesModule } from './routes/routes.module'
import { PoisModule } from './pois/pois.module'
import { ColsModule } from './cols/cols.module'
import { FitFilesModule } from './fit-files/fit-files.module'
import { NoGoZonesModule } from './no-go-zones/no-go-zones.module'
import { SurfaceModule } from './surface/surface.module'
import { LandcoverModule } from './landcover/landcover.module'
import { WorldWeatherModule } from './world-weather/world-weather.module'
import { WorldTintModule } from './world-tint/world-tint.module'
import { TerrainModule } from './terrain/terrain.module'
import { OvertureBuildingsModule } from './buildings/overture-buildings.module'
import { CropsModule } from './crops/crops.module'
import { ForestTypeModule } from './forest-type/forest-type.module'
import { BuiltUpModule } from './built-up/built-up.module'
import { HealthModule } from './health/health.module'
import { CheckEventsModule } from './check-events/check-events.module'
import { SayTheRideModule } from './say-the-ride/say-the-ride.module'
import { RidesModule } from './rides/rides.module'
import { RacesModule } from './races/races.module'
import { StravaModule } from './strava/strava.module'
import { IntervalsModule } from './intervals/intervals.module'
import { PresenceModule } from './presence/presence.module'
import { MetricsModule } from './metrics/metrics.module'
import { WorldCellsModule } from './world-cells/world-cells.module'
import { RideTelemetryModule } from './ride-telemetry/ride-telemetry.module'

@Module({
  imports: [
    SentryModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
    }),
    TypeOrmModule.forRoot(databaseConfig()),
    AuthModule,
    UsersModule,
    RoutingModule,
    RoutesModule,
    PoisModule,
    ColsModule,
    FitFilesModule,
    NoGoZonesModule,
    SurfaceModule,
    LandcoverModule,
    WorldWeatherModule,
    WorldTintModule,
    TerrainModule,
    OvertureBuildingsModule,
    CropsModule,
    ForestTypeModule,
    BuiltUpModule,
    HealthModule,
    CheckEventsModule,
    RidesModule,
    RacesModule,
    PresenceModule,
    MetricsModule,
    WorldCellsModule,
    RideTelemetryModule,
    // Strava remains off without STRAVA_ENABLED and complete server credentials.
    StravaModule.register(),
    IntervalsModule,
    // After ConfigModule: reads SAY_THE_RIDE_ENABLED once .env is loaded. Off by default
    SayTheRideModule.register(),
  ],
  controllers: [CompanionTickets, OAuthController, McpController],
  providers: [{ provide: APP_GUARD, useClass: HostedGuard }, { provide: APP_FILTER, useClass: SentryGlobalFilter }],
})
export class AppModule {}

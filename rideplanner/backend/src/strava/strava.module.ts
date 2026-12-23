import { Ride } from '../rides/entities/ride.entity'
import { StravaLink } from './entities/strava-link.entity'
import { StravaUpload } from './entities/strava-upload.entity'
import { DynamicModule, Logger, Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { StravaAccount } from './entities/strava-account.entity'
import { STRAVA_CONFIG, stravaConfig } from './strava.config'
import { StravaController, StravaDisabledController } from './strava.controller'
import { StravaHttp } from './strava-http'
import { StravaService } from './strava.service'
import { UsersModule } from '../users/users.module'

/**
 * Strava upload for indoor rides. Off by default: only a status
 * answer { enabled: false } and 404s, no Strava call ever. On: OAuth link, sealed tokens,
 * FIT upload and status
 */
@Module({})
export class StravaModule {
  static register(env: NodeJS.ProcessEnv = process.env): DynamicModule {
    const config = stravaConfig(env)
    const logger = new Logger('Strava')
    if (!config.enabled) {
      if (env.STRAVA_ENABLED?.trim().toLowerCase() === 'true') logger.warn(`Off: ${config.disabledReason}`)
      // The table exists either way (the migration), so switching on needs no migration step
      return { module: StravaModule, controllers: [StravaDisabledController] }
    }
    logger.log('On: OAuth link and FIT upload')
    return {
      module: StravaModule,
      imports: [TypeOrmModule.forFeature([StravaAccount, Ride, StravaUpload, StravaLink]), UsersModule],
      controllers: [StravaController],
      providers: [{ provide: STRAVA_CONFIG, useValue: config }, StravaHttp, StravaService],
    }
  }
}

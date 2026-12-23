import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { MulterModule } from '@nestjs/platform-express'
import { RoutesController } from './routes.controller'
import { RoutesService } from './routes.service'
import { ShareLinksService } from './share-links.service'
import { LegacyShareTokenMigration } from './legacy-share-token.migration'
import { Route } from './entities/route.entity'
import { RouteShareLink } from './entities/route-share-link.entity'
import { FitFilesModule } from '../fit-files/fit-files.module'
import { UsersModule } from '../users/users.module'

@Module({
  imports: [
    TypeOrmModule.forFeature([Route, RouteShareLink]),
    FitFilesModule,
    UsersModule,
    MulterModule.register({
      limits: {
        fileSize: 10 * 1024 * 1024, // 10MB limit
      },
    }),
  ],
  controllers: [RoutesController],
  providers: [RoutesService, ShareLinksService, LegacyShareTokenMigration],
  exports: [RoutesService, ShareLinksService],
})
export class RoutesModule {}

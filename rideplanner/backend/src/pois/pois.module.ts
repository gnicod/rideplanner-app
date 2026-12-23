import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { PoiSearchController, PoisController, PublicPoisController, ShareLinkPoisController } from './pois.controller'
import { PoisService } from './pois.service'
import { OverpassService } from './overpass.service'
import { LocalPoiService } from './local-poi.service'
import { LocalOsmService } from './local-osm.service'
import { OverpassCache } from './entities/overpass-cache.entity'
import { RoutePoi } from './entities/route-poi.entity'
import { SharedPoi } from './entities/shared-poi.entity'
import { RoutesModule } from '../routes/routes.module'
import { WorldExtrasController } from './world-extras.controller'
import { WorldRoadsController } from './world-roads.controller'

@Module({
  imports: [TypeOrmModule.forFeature([OverpassCache, RoutePoi, SharedPoi]), RoutesModule],
  // ThrottlerGuard on PoiSearchController reads the global throttler options registered by RoutingModule
  controllers: [
    PoiSearchController,
    PoisController,
    PublicPoisController,
    ShareLinkPoisController,
    WorldExtrasController,
    WorldRoadsController,
  ],
  providers: [PoisService, OverpassService, LocalPoiService, LocalOsmService],
  exports: [PoisService, OverpassService],
})
export class PoisModule {}

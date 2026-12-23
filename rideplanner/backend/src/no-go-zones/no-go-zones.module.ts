import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { NoGoZone } from './entities/no-go-zone.entity'
import { NoGoZonesService } from './no-go-zones.service'
import { NoGoZonesController } from './no-go-zones.controller'
import { UsersModule } from '../users/users.module'

@Module({
  imports: [TypeOrmModule.forFeature([NoGoZone]), UsersModule],
  controllers: [NoGoZonesController],
  providers: [NoGoZonesService],
  exports: [NoGoZonesService],
})
export class NoGoZonesModule {}

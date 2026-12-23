import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { Race } from './entities/race.entity'
import { RacesService } from './races.service'
import { RacesController } from './races.controller'
import { UsersModule } from '../users/users.module'

@Module({
  imports: [TypeOrmModule.forFeature([Race]), UsersModule],
  controllers: [RacesController],
  providers: [RacesService],
})
export class RacesModule {}

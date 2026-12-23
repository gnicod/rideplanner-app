import { Module } from '@nestjs/common'
import { BuiltUpController } from './built-up.controller'
import { BuiltUpService } from './built-up.service'

// ThrottlerGuard reads the global throttler options registered by RoutingModule
@Module({
  controllers: [BuiltUpController],
  providers: [BuiltUpService],
})
export class BuiltUpModule {}

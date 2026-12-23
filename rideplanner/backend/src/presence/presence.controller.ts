import { Body, Controller, HttpCode, Post, Request, UseGuards } from '@nestjs/common'
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard'
import { PresenceBeatDto } from './dto/presence-beat.dto'
import { PresenceService } from './presence.service'

/**
 * POST /v1/presence: an open tab's beat (app, screen, mode, ~20 km cell). Auth optional: a valid
 * Bearer only marks the tab signed in, a missing or bad one is fine. Always 204, even when the
 * beat is dropped (rate limit, cap): a script learns nothing from the answer
 */
@Controller('presence')
export class PresenceController {
  constructor(private readonly presence: PresenceService) {}

  @UseGuards(OptionalJwtAuthGuard)
  @Post()
  @HttpCode(204)
  async beat(@Body() dto: PresenceBeatDto, @Request() req: { user?: unknown; ip?: string }): Promise<void> {
    await this.presence.beat(dto, !!req.user, req.ip || 'unknown')
  }
}

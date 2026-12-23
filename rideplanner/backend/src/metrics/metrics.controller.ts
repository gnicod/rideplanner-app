import { Controller, Get, Headers, NotFoundException, Res } from '@nestjs/common'
import type { Response } from 'express'
import { MetricsService } from './metrics.service'

/**
 * GET /v1/metrics for Prometheus (in-cluster scrape of the backend Service, every 15 s).
 * No guard: the scrape has no token. A request that came through the public nginx proxy carries
 * X-Forwarded-For and gets a 404, so the counts stay inside the cluster
 */
@Controller('metrics')
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  @Get()
  async scrape(@Headers('x-forwarded-for') forwardedFor: string | undefined, @Res() res: Response): Promise<void> {
    if (forwardedFor) throw new NotFoundException()
    const body = await this.metrics.render()
    res.set({ 'Content-Type': this.metrics.contentType, 'Cache-Control': 'no-store' })
    res.send(body)
  }
}

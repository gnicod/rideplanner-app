import { ExecutionContext, HttpException, Injectable, SetMetadata } from '@nestjs/common'
import type { Request, Response } from 'express'
import { JwtAuthGuard } from './jwt-auth.guard'

const MCP_ENDPOINT = Symbol('mcpEndpoint')
export const McpEndpoint = () => SetMetadata(MCP_ENDPOINT, true)
const PUBLIC_READ = Symbol('publicRead')
export const PublicRead = () => SetMetadata(PUBLIC_READ, true)

function limit(key: string, fallback: number) {
  const n = Number(process.env[key])
  return Number.isSafeInteger(n) && n > 0 ? n : fallback
}

// Budgets are per API process. Bound the identity map even under IP churn.
@Injectable()
export class HostedGuard extends JwtAuthGuard {
  private minute = -1
  private count = 0
  private active = 0
  private readonly counts = new Map<string, number>()

  async canActivate(context: ExecutionContext) {
    const http = context.switchToHttp()
    const req = http.getRequest<Request & { user?: { auth0Id: string } }>()
    const res = http.getResponse<Response>()
    const read = req.method === 'GET' || req.method === 'HEAD'
    if (read && (req.path === '/v1/health' || req.path === '/v1/metrics')) return true
    const shared = (read && Reflect.getMetadata(PUBLIC_READ, context.getHandler()) === true) ||
      Reflect.getMetadata(MCP_ENDPOINT, context.getHandler()) === true
    if (!shared && !(await super.canActivate(context))) return false

    const minute = Math.floor(Date.now() / 60000)
    if (this.minute !== minute) {
      this.minute = minute
      this.count = 0
      this.counts.clear()
    }
    const key = shared ? 'ip:' + req.ip : 'account:' + req.user?.auth0Id
    const used = this.counts.get(key) ?? 0
    const budget = shared ? limit('PUBLIC_READ_RPM', 30) : limit('ACCOUNT_RPM', 600)
    if (used >= budget || this.count >= limit('API_RPM', 6000) || this.active >= limit('API_CONCURRENCY', 100)) {
      res.setHeader('Retry-After', '60')
      throw new HttpException('Request limit reached', 429)
    }
    this.counts.set(key, used + 1)
    this.count++
    this.active++
    res.once('close', () => { this.active-- })
    return true
  }
}

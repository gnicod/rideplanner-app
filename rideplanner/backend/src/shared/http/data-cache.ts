import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common'
import type { Observable } from 'rxjs'
import { tap } from 'rxjs/operators'

// Map data that does not change with the rider (landcover, built-up, forest type, crops, the colour tint, OSM roads and
// extras) is cached 30 days behind the handlers (Redis, overpass_cache), so the browser may keep it a day and reuse it a
// week while it revalidates in the background (the ETag Express adds to JSON answers does the 304). Without a
// Cache-Control every game start asked all of it again, each request counted by the throttler.
export const DATA_CACHE_CONTROL = 'public, max-age=86400, stale-while-revalidate=604800'
/** A cell nobody baked yet, a tile with nothing: asked again soon, but not on every frame of a flight */
export const NOT_FOUND_CACHE_CONTROL = 'public, max-age=300'

interface HeaderResponse {
  headersSent?: boolean
  getHeader(name: string): unknown
  setHeader(name: string, value: string): unknown
}

/** An answer served from an old cache row because the source failed: not worth keeping a day */
function isStale(body: unknown): boolean {
  return typeof body === 'object' && body !== null && (body as { stale?: unknown }).stale === true
}

/**
 * Sets DATA_CACHE_CONTROL on a successful answer, only after the handler returned: an error never carries it (a header
 * set before a throw would stay on the error response). A handler that set its own Cache-Control keeps it, and a stale
 * answer gets a short one
 */
@Injectable()
export class DataCacheInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      tap((body) => {
        const res = context.switchToHttp().getResponse<HeaderResponse>()
        if (res.headersSent || res.getHeader('Cache-Control')) return
        res.setHeader('Cache-Control', isStale(body) ? NOT_FOUND_CACHE_CONTROL : DATA_CACHE_CONTROL)
      }),
    )
  }
}

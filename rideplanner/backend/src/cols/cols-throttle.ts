import { Inject, Injectable } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { InjectThrottlerStorage, ThrottlerGuard, ThrottlerModuleOptions, ThrottlerStorage } from '@nestjs/throttler'
import { envLimit, perClientThrottlerOptions } from '../routing/routing-throttle.config'

// The col endpoints are anonymous like routing, and throttled the same way (per IP, per
// account, plus an anonymous backstop), but they are cheap indexed reads fired by map
// pans and search typing, so the limits are higher. The frontend debounces both.
export const ANONYMOUS_COLS_PER_MINUTE = 120
export const USER_COLS_PER_MINUTE = 300
export const ANONYMOUS_GLOBAL_COLS_PER_MINUTE = 3000
export const COLS_THROTTLE_MESSAGE = 'Too many col requests. Please wait a moment and try again.'

export function colsThrottlerOptions(): ThrottlerModuleOptions {
  return perClientThrottlerOptions({
    anonymous: envLimit('COLS_ANON_LIMIT_PER_MIN', ANONYMOUS_COLS_PER_MINUTE),
    user: envLimit('COLS_USER_LIMIT_PER_MIN', USER_COLS_PER_MINUTE),
    anonymousGlobal: envLimit('COLS_ANON_GLOBAL_LIMIT_PER_MIN', ANONYMOUS_GLOBAL_COLS_PER_MINUTE),
    errorMessage: COLS_THROTTLE_MESSAGE,
  })
}

export const COLS_THROTTLER_OPTIONS = Symbol('COLS_THROTTLER_OPTIONS')

/**
 * ThrottlerModule is global and RoutingModule already registered it, so a second
 * forRoot would fight over the same tokens. This guard brings its own limits and reuses
 * the global counter store (Redis when available): one connection, and the keys can't
 * collide because they hash the controller and handler names
 */
@Injectable()
export class ColsThrottlerGuard extends ThrottlerGuard {
  constructor(
    @Inject(COLS_THROTTLER_OPTIONS) options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storage: ThrottlerStorage,
    reflector: Reflector,
  ) {
    super(options, storage, reflector)
  }
}

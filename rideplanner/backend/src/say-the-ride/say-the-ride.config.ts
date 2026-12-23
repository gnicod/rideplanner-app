/**
 * "Say the ride" (R41): a rider types a sentence, an AI model turns it into constraints, and
 * our batch BRouter builds the loops. Everything here is off unless SAY_THE_RIDE_ENABLED is
 * 'true' AND an API key AND a batch BRouter URL are set; a missing piece keeps it off (404).
 */

/** Haiku-class by default (CEO decision: ~$0.002 a sentence). SAY_THE_RIDE_MODEL overrides */
export const DEFAULT_MODEL = 'claude-haiku-4-5-20251001'
export const DEFAULT_USER_DAILY_LIMIT = 20
export const DEFAULT_GLOBAL_DAILY_LIMIT = 200
export const DEFAULT_ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages'
/** OpenRouter speaks the OpenAI chat API. DeepSeek V4 Pro (founder: a Chinese model; ~$0.0001 a sentence, forced tool call OK in en/fr/es) */
export const DEFAULT_OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions'
export const DEFAULT_OPENROUTER_MODEL = 'deepseek/deepseek-v4-pro'

export type AiProvider = 'anthropic' | 'openrouter'

export const SAY_THE_RIDE_CONFIG = Symbol('SAY_THE_RIDE_CONFIG')
export const SAY_THE_RIDE_QUEUE = 'say-the-ride'

export interface SayTheRideConfig {
  enabled: boolean
  /** Why it's off, for the boot log (never the key itself) */
  disabledReason: string | null
  provider: AiProvider
  apiKey: string
  /** Endpoint of the chosen provider */
  modelUrl: string
  model: string
  /** Loops are routed here only: never BROUTER_URL, never brouter.de */
  batchUrl: string
  userDailyLimit: number
  globalDailyLimit: number
  /**
   * Routes in flight at once on brouter-batch, across every job in this pod. Keep it at the
   * batch RouteServer's maxthreads minus one (k8s/brouter-batch.yaml): one more request makes
   * BRouter kill the oldest, and its readiness probe needs a free thread too. 1 = one at a time
   */
  batchConcurrency: number
}

/** Safe with any brouter-batch (2 threads): k8s/backend.yaml raises it once batch has 4 */
export const DEFAULT_BATCH_CONCURRENCY = 1
const MAX_BATCH_CONCURRENCY = 8

function positiveInt(value: string | undefined, fallback: number): number {
  const n = Number(value)
  return Number.isInteger(n) && n > 0 ? n : fallback
}

export function sayTheRideConfig(env: NodeJS.ProcessEnv = process.env): SayTheRideConfig {
  const flag = env.SAY_THE_RIDE_ENABLED?.trim().toLowerCase() === 'true'
  // OPENROUTER_API_KEY picks OpenRouter; ANTHROPIC_API_KEY the Anthropic API (both Secret ai-api)
  const openRouterKey = env.OPENROUTER_API_KEY?.trim() ?? ''
  const provider: AiProvider = openRouterKey ? 'openrouter' : 'anthropic'
  const apiKey = openRouterKey || (env.ANTHROPIC_API_KEY?.trim() ?? '')
  const batchUrl = env.BROUTER_BATCH_URL?.trim() ?? ''

  let disabledReason: string | null = null
  if (!flag) disabledReason = 'SAY_THE_RIDE_ENABLED is not true'
  else if (!apiKey) disabledReason = 'OPENROUTER_API_KEY or ANTHROPIC_API_KEY is not set (Secret ai-api)'
  else if (!batchUrl) disabledReason = 'BROUTER_BATCH_URL is not set'

  return {
    enabled: disabledReason === null,
    disabledReason,
    provider,
    apiKey,
    modelUrl:
      provider === 'openrouter'
        ? env.SAY_THE_RIDE_OPENROUTER_URL?.trim() || DEFAULT_OPENROUTER_URL
        : env.SAY_THE_RIDE_ANTHROPIC_URL?.trim() || DEFAULT_ANTHROPIC_URL,
    model: env.SAY_THE_RIDE_MODEL?.trim() || (provider === 'openrouter' ? DEFAULT_OPENROUTER_MODEL : DEFAULT_MODEL),
    batchUrl,
    userDailyLimit: positiveInt(env.SAY_THE_RIDE_USER_DAILY_LIMIT, DEFAULT_USER_DAILY_LIMIT),
    globalDailyLimit: positiveInt(env.SAY_THE_RIDE_GLOBAL_DAILY_LIMIT, DEFAULT_GLOBAL_DAILY_LIMIT),
    batchConcurrency: Math.min(
      MAX_BATCH_CONCURRENCY,
      positiveInt(env.BROUTER_BATCH_CONCURRENCY, DEFAULT_BATCH_CONCURRENCY),
    ),
  }
}

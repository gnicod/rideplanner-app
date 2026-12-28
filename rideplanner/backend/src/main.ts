import './instrument'
import { CompanionTickets } from './companion-account'
import { attachCompanion } from './companion'
import { NestFactory } from '@nestjs/core'
import { ValidationPipe } from '@nestjs/common'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { AppModule } from './app.module'
import { parseTrustProxy } from './config/trust-proxy.config'
import { responseCompression } from './config/compression.config'
import { httpMetricsMiddleware } from './metrics/metrics'

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  })

  // Real client IP for rate limiting (see config/trust-proxy.config.ts)
  app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY))

  // Prometheus request counts and durations by route template (GET /v1/metrics)
  app.use(httpMetricsMiddleware)

  // Gzip JSON and binary answers over 1 KB (level 4), not the PNG terrain tiles: compression.config.ts
  app.use(responseCompression())

  // The anonymous OAuth and MCP endpoints never need a ride track upload.
  app.use('/v1/mcp', require('express').json({ limit: '32kb' }),
    require('express').urlencoded({ limit: '16kb', extended: false }))
  // Increase JSON body size limit
  app.use(require('express').json({ limit: '50mb' }))
  app.use(require('express').urlencoded({ limit: '50mb', extended: true }))

  // Enable CORS for frontend
  const allowedOrigins = (
    process.env.CORS_ORIGIN || 'http://localhost:5173'
  ).split(',')
  app.use('/v1/mcp', (req, res, next) => {
    if (req.headers.origin && !allowedOrigins.includes(req.headers.origin)) return res.sendStatus(403)
    next()
  })
  app.enableCors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true)
      } else {
        callback(new Error(`CORS: origin ${origin} not allowed`))
      }
    },
    credentials: true,
  })

  // Enable validation pipes globally
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  )

  // Set global prefix for API versioning
  app.setGlobalPrefix('v1')

  const port = process.env.PORT || 3000
  attachCompanion(app.getHttpServer(), allowedOrigins, app.get(CompanionTickets))
  await app.listen(port)
  console.log(`🚀 Backend running on http://localhost:${port}/v1`)
}
bootstrap()

import { ExecutionContext } from '@nestjs/common'
import { EventEmitter } from 'node:events'
import { HostedGuard, PublicRead } from './hosted.guard'

class Example {
  @PublicRead()
  read() {}
  compute() {}
}

function request(handler: () => void, method = 'GET') {
  const response = Object.assign(new EventEmitter(), { setHeader: jest.fn() })
  const req = { path: '/v1/routes/public/123', ip: '127.0.0.1', headers: {}, method }
  const context = {
    getHandler: () => handler,
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => response }),
  } as unknown as ExecutionContext
  return { context, response }
}

it('bounds guest reads and denies unmarked operations and writes', async () => {
  const guard = new HostedGuard()
  const { read, compute } = Example.prototype
  const { context, response } = request(read)
  for (let i = 0; i < 30; i++) {
    await expect(guard.canActivate(context)).resolves.toBe(true)
    response.emit('close')
  }
  await expect(guard.canActivate(context)).rejects.toMatchObject({ status: 429 })
  for (const attempt of [request(compute), request(read, 'POST')]) {
    await expect(guard.canActivate(attempt.context)).rejects.toThrow()
  }
})

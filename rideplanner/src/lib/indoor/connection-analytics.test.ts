import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { trackDevice } from '../analytics'
import { ConnectionAnalytics } from './connection-analytics'
import { ControllerHub } from './controllers'
import { DeviceManager } from './device-manager'
import { deviceProfile } from './device-profile'
import { FTMS_SERVICE, HR_SERVICE, INDOOR_BIKE_DATA } from './ftms'
import { CP_SERVICE, CSC_SERVICE } from './sensors'
import type { BtCharacteristic, BtServer } from './web-bluetooth'

const request = vi.fn().mockResolvedValue({})
const payloads = () => request.mock.calls.map(([, options]) => JSON.parse(options.body).payload)
beforeEach(() => {
  request.mockClear()
  vi.stubGlobal('fetch', request)
  vi.stubGlobal('navigator', {})
  vi.stubGlobal('location', new URL('https://example.org/ride/?private#/route/private'))
  vi.stubGlobal('localStorage', { getItem: () => null })
  vi.stubEnv('VITE_UMAMI_RIDE_ID', 'site')
  vi.stubEnv('VITE_UMAMI_ENDPOINT', 'https://stats.example.org/api/send')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  expect(JSON.stringify(request.mock.calls)).not.toMatch(/private|alice|123456|aa:bb|@/i)
})

it.each([
  ['KICKR CORE 2 #123456', 'Wahoo', 'KICKR CORE 2'],
  ['Wahoo KICKR CORE_123456', 'Wahoo', 'KICKR CORE'],
  ['Tacx NEO 2T AA:BB', 'Tacx', 'NEO 2T'],
  ['ELITE DIRETO XR-123456', 'Elite', 'Direto XR'],
  ['Garmin Alice', 'Garmin', 'unknown'],
  ['Alice’s bike <alice@example.org>', 'unknown', 'unknown'],
  ['Alice KICKR CORE', 'unknown', 'unknown'],
  ['KICKRish', 'unknown', 'unknown'],
])('only emits product literals for %s', (name, brand, model) => {
  trackDevice('pair_connected', 'trainer', 'chooser', name)
  expect(payloads()[0].data).toMatchObject({ brand, model, method: 'bluetooth', kind: 'trainer' })
})

function fakeDevice(service: number, name: string) {
  const ch: BtCharacteristic = Object.assign(new EventTarget(), {
    startNotifications: async () => ch, stopNotifications: async () => ch,
  })
  const gatt: BtServer = {
    connected: true, connect: async () => gatt, disconnect() {},
    async getPrimaryService(uuid) {
      if (uuid !== service) throw Error('private')
      return { async getCharacteristic(id) {
        if (service === FTMS_SERVICE && id !== INDOOR_BIKE_DATA) throw Error('private')
        return ch
      } }
    },
  }
  return Object.assign(new EventTarget(), { id: 'private-id-123456', name, gatt })
}

it.each([
  [HR_SERVICE, 'Polar H10 123456', 'hr', 'Polar', 'H10'],
  [CP_SERVICE, 'ASSIOMA-123456', 'power', 'Favero', 'Assioma'],
  [CSC_SERVICE, 'Garmin Cadence Sensor 2 Alice', 'cadence', 'Garmin', 'Cadence Sensor 2'],
] as const)('uses the selected service for %s and records reconnects', async (service, name, kind, brand, model) => {
  vi.useFakeTimers()
  const device = fakeDevice(service, name)
  const manager = new DeviceManager({ requestDevice: async () => device }, { autoConnect: false })
  try {
    await manager.connect('sensor')
    await manager.reconnect(kind)
    device.dispatchEvent(new Event('gattserverdisconnected'))
    await vi.advanceTimersByTimeAsync(500)
    expect(payloads().map(p => p.name)).toEqual(['pair_start', 'pair_connected', 'reconnect_success', 'reconnect_success'])
    expect(payloads()[1].data).toMatchObject({ kind, brand, model, device: 'sensor', method: 'bluetooth' })
    expect(payloads()[2].data.source).toBe('manual')
    expect(payloads()[3].data.source).toBe('automatic')
  } finally { manager.dispose() }
})

it('reports chooser and controller errors without raw messages, IDs or arbitrary model hints', async () => {
  const manager = new DeviceManager({ requestDevice: async () => { throw new DOMException('Alice', 'SecurityError') } })
  const hub = new ControllerHub({ requestDevice: async () => fakeDevice(HR_SERVICE, 'Zwift Click v2 Alice') },
    { onChange() {}, onPress() {} })
  try {
    await manager.connect('trainer')
    await hub.connect()
    expect(payloads()[1]).toMatchObject({ name: 'pair_failed', data: { reason: 'btDenied' } })
    expect(payloads()[3]).toMatchObject({ name: 'pair_failed', data: {
      reason: 'notController', brand: 'Zwift', model: 'Click v2', kind: 'shifter',
    } })
    expect(deviceProfile('controller', 'Zwift SF2 Alice', 'Play')).toMatchObject({ model: 'Play', kind: 'controller' })
    expect(deviceProfile('controller', 'Zwift SF2 Alice', 'Alice')).toMatchObject({ model: 'unknown' })
  } finally {
    manager.dispose()
    hub.dispose()
  }
})

it('limits polling failures, reports recovery and distinguishes a Companion phone', () => {
  const link = new ConnectionAnalytics()
  for (let i = 0; i < 10; i++) link.result('trainer', 'Alice', { status: 'failed', reason: 'noAnswer' }, 'automatic')
  link.result('trainer', 'Alice', { status: 'connected' }, 'automatic')
  trackDevice('pair_connected', 'phone', 'automatic')
  expect(payloads().map(p => p.name)).toEqual(['reconnect_failed', 'reconnect_success', 'pair_connected'])
  expect(payloads()[2].data).toMatchObject({ kind: 'phone', method: 'companion', brand: 'unknown', model: 'unknown' })
})

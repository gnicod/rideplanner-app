import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CONNECT_TIMEOUT_MS, DeviceManager } from './device-manager'
import { HR_SERVICE } from './ftms'
import type { BtCharacteristic, BtServer } from './web-bluetooth'

function strap() {
  const ch: BtCharacteristic = Object.assign(new EventTarget(), {
    async startNotifications(): Promise<BtCharacteristic> { return ch },
    async stopNotifications(): Promise<BtCharacteristic> { return ch },
  })
  const gatt = {
    connected: false,
    async connect(): Promise<BtServer> {
      this.connected = true
      return this
    },
    disconnect() {
      this.connected = false
      device.dispatchEvent(new Event('gattserverdisconnected'))
    },
    async getPrimaryService(uuid: number | string) {
      if (uuid !== HR_SERVICE) throw new Error('Unsupported service')
      return { getCharacteristic: async () => ch }
    },
  }
  const device = Object.assign(new EventTarget(), { id: 'strap', name: 'HR', gatt })
  const requestDevice = vi.fn(async () => device)
  const manager = new DeviceManager({ requestDevice }, { loadRemembered: async () => [] })
  function pulse(bpm: number) {
    Object.assign(ch, { value: new DataView(Uint8Array.of(0, bpm).buffer) })
    ch.dispatchEvent(new Event('characteristicvaluechanged'))
  }
  return { manager, gatt, requestDevice, ch, pulse }
}

describe('heart rate reconnect', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('keeps retrying a dropped strap when Add sensors is cancelled', async () => {
    const { manager, gatt, requestDevice, pulse } = strap()
    await manager.connect('sensor')
    pulse(110)
    expect(manager.getSnapshot().hr.bpm).toBe(110)
    gatt.disconnect()
    expect(manager.getSnapshot().hr.bpm).toBeUndefined()
    requestDevice.mockRejectedValueOnce(new Error('Cancelled'))
    await manager.connect('sensor')
    await vi.advanceTimersByTimeAsync(500)
    pulse(125)
    expect(manager.getSnapshot().hr.bpm).toBe(125)
    manager.dispose()
  })

  it('reopens the sensor picker if discovery failed before the first pairing', async () => {
    const { manager, gatt } = strap()
    vi.spyOn(gatt, 'connect').mockRejectedValueOnce(new Error('Out of range'))
    await manager.connect('sensor')
    expect(manager.getSnapshot().hr.link.status).toBe('failed')
    await manager.reconnect('hr')
    expect(manager.getSnapshot().hr.link.status).toBe('connected')
    manager.dispose()
  })

  it('retries when the strap stops responding while enabling notifications', async () => {
    const { manager, gatt, ch, pulse } = strap()
    await manager.connect('sensor')
    vi.spyOn(ch, 'startNotifications').mockImplementationOnce(() => new Promise(() => {}))
    gatt.disconnect()
    await vi.advanceTimersByTimeAsync(500 + CONNECT_TIMEOUT_MS + 1000)
    pulse(130)
    expect(manager.getSnapshot().hr.bpm).toBe(130)
    manager.dispose()
  })
})

describe('Companion device setup', () => {
  it('only connects granted saved devices and leaves active links alone', async () => {
    const { manager: local, requestDevice, gatt } = strap()
    local.dispose()
    const device = await requestDevice()
    requestDevice.mockClear()
    const connect = vi.spyOn(gatt, 'connect')
    const getDevices = vi.fn(async () => [device])
    getDevices.mockResolvedValueOnce([])
    const manager = new DeviceManager({ requestDevice, getDevices }, {
      autoConnect: false,
      loadRemembered: async () => [{ kind: 'hr', name: 'HR', id: 'strap', lastUsed: 0 }],
    })
    await expect(manager.connectSaved()).resolves.toBe(false)
    expect(manager.getSnapshot().hr.link.status).toBe('idle')
    await expect(manager.connectSaved()).resolves.toBe(true)
    expect(manager.getSnapshot().hr.link.status).toBe('connected')
    await manager.connectSaved()
    expect(connect).toHaveBeenCalledTimes(1)
    expect(requestDevice).not.toHaveBeenCalled()
    manager.dispose()
  })
})

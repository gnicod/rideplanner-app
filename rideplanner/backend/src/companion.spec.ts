import { EventEmitter } from 'node:events'
import type { Socket } from 'socket.io'
import { relay } from './companion'

function createPair() {
  const phone = new EventEmitter()
  const host = { emit: jest.fn() }
  relay(phone as unknown as Socket, false, () => host as unknown as Socket)
  return { phone, host }
}

describe('companion scene relay', () => {
  it('relays valid raceMode updates from phone to host', () => {
    const { phone, host } = createPair()
    phone.emit('scene', 'raceMode', 'data', 12345)
    phone.emit('scene', 'raceMode', 'tv', 12346)
    expect(host.emit).toHaveBeenNthCalledWith(1, 'scene', 'raceMode', 'data', 12345)
    expect(host.emit).toHaveBeenNthCalledWith(2, 'scene', 'raceMode', 'tv', 12346)
  })

  it('drops invalid raceMode values and non-integer stamps', () => {
    const { phone, host } = createPair()
    phone.emit('scene', 'raceMode', 'invalid', 12345)
    phone.emit('scene', 'raceMode', 123, 12345)
    phone.emit('scene', 'raceMode', null, 12345)
    phone.emit('scene', 'raceMode', 'data', '12345')
    phone.emit('scene', 'raceMode', 'tv', 12.5)
    expect(host.emit).not.toHaveBeenCalled()
  })

  it('keeps relaying valid weather and solar updates and drops invalid solar', () => {
    const { phone, host } = createPair()
    phone.emit('scene', 'weather', 'clear', 12345)
    phone.emit('scene', 'solar', 720, 12346)
    phone.emit('scene', 'solar', 725, 12347)
    expect(host.emit).toHaveBeenCalledTimes(2)
    expect(host.emit).toHaveBeenNthCalledWith(1, 'scene', 'weather', 'clear', 12345)
    expect(host.emit).toHaveBeenNthCalledWith(2, 'scene', 'solar', 720, 12346)
  })
})

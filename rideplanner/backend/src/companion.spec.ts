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

describe('companion raceErg relay', () => {
  it('relays valid raceErg commands from phone to host', () => {
    const { phone, host } = createPair()
    phone.emit('raceErg', 'toggle', 100)
    phone.emit('raceErg', 'up5', 101)
    phone.emit('raceErg', 'down5', 102)
    phone.emit('raceErg', 0, 103)
    phone.emit('raceErg', 4, 104)
    expect(host.emit).toHaveBeenCalledTimes(5)
    expect(host.emit).toHaveBeenNthCalledWith(1, 'raceErg', 'toggle', 100)
    expect(host.emit).toHaveBeenNthCalledWith(2, 'raceErg', 'up5', 101)
    expect(host.emit).toHaveBeenNthCalledWith(3, 'raceErg', 'down5', 102)
    expect(host.emit).toHaveBeenNthCalledWith(4, 'raceErg', 0, 103)
    expect(host.emit).toHaveBeenNthCalledWith(5, 'raceErg', 4, 104)
  })

  it('drops invalid raceErg commands and non-integer stamps', () => {
    const { phone, host } = createPair()
    phone.emit('raceErg', 'invalid', 100)
    phone.emit('raceErg', -1, 100)
    phone.emit('raceErg', 5, 100)
    phone.emit('raceErg', 1.5, 100)
    phone.emit('raceErg', null, 100)
    phone.emit('raceErg', 'toggle', '100')
    phone.emit('raceErg', 'up5', 12.5)
    expect(host.emit).not.toHaveBeenCalled()
  })
})

describe('companion race radio', () => {
  it('only sends bounded radio cues from host to phone', () => {
    const host = new EventEmitter()
    const phone = { emit: jest.fn() }
    relay(host as unknown as Socket, true, () => phone as unknown as Socket)
    const cue = { kind: 'warn', key: 'attack', variant: 1, language: 'fr', volume: 0.6 }
    host.emit('radio', cue)
    host.emit('radio', { ...cue, kind: 'other' })
    host.emit('radio', { ...cue, key: '../attack' })
    host.emit('radio', { ...cue, volume: NaN })
    host.emit('radioReady', true, 123)
    expect(phone.emit).toHaveBeenCalledTimes(1)
    expect(phone.emit).toHaveBeenCalledWith('radio', cue)
  })

  it('only forwards stamped readiness from the phone', () => {
    const { phone, host } = createPair()
    phone.emit('radioReady', true, 123)
    phone.emit('radioReady', false, 124)
    phone.emit('radioReady', 'true', 125)
    phone.emit('radioReady', true, null)
    phone.emit('radio', { kind: 'info', key: 'mark', variant: 0, language: 'en', volume: 1 })
    expect(host.emit).toHaveBeenCalledTimes(2)
    expect(host.emit).toHaveBeenLastCalledWith('radioReady', false, 124)
  })
})

describe('team radio', () => {
  it('only relays known orders with an integer frame timestamp', () => {
    const { phone, host } = createPair()
    phone.emit('teamOrder', 'work', 101)
    phone.emit('teamOrder', 'protect', 102)
    phone.emit('teamOrder', 'unknown', 103)
    phone.emit('teamOrder', 'weak', '104')
    phone.emit('teamOrder', {}, 105)
    expect(host.emit.mock.calls).toEqual([['teamOrder', 'work', 101], ['teamOrder', 'protect', 102]])
  })
})

import { EventEmitter } from 'node:events'
import type { Socket } from 'socket.io'
import { AccountRides, launchMenu } from './companion-account'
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

describe('account race launcher', () => {
  function peer(id: string) {
    return Object.assign(new EventEmitter(), { id, volatile: { emit: jest.fn() } })
  }

  it('bounds device status and only shares it during setup', () => {
    const menu = { phase: 'ready', choices: ['Connect saved devices'], devices: 'Trainer · Saved' }
    expect(launchMenu(menu)).toEqual(menu)
    expect(launchMenu({ ...menu, phase: 'choose' })).toBeUndefined()
    expect(launchMenu({ ...menu, devices: { id: 'unknown' } })).toBeUndefined()
    expect(launchMenu({ ...menu, devices: 'x'.repeat(513) })).toBeUndefined()
  })

  it('only accepts bounded menus', () => {
    expect(launchMenu({ phase: 'choose', choices: ['Coast'] })).toBeDefined()
    for (const choices of [[], [null], [''], ['x'.repeat(161)], Array(65).fill('test')]) {
      expect(launchMenu({ phase: 'ready', choices })).toBeUndefined()
    }
    expect(launchMenu({ phase: 'other', choices: ['test'] })).toBeUndefined()
  })

  it('only accepts matching cards with local artwork identifiers', () => {
    const card = { kind: 'free', cover: 'jura', detail: 'Open world' }
    const menu = { phase: 'choose', choices: ['Jura'], cards: [card] }
    expect(launchMenu(menu)).toEqual(menu)
    expect(launchMenu({ ...menu, phase: 'ready' })).toBeUndefined()
    expect(launchMenu({ ...menu, cards: [] })).toBeUndefined()
    for (const invalid of [{ cover: '../external' }, { kind: 'other' }, { detail: 1 }]) {
      expect(launchMenu({ ...menu, cards: [{ ...card, ...invalid }] })).toBeUndefined()
    }
  })

  it('launches the scheduled PC action without accepting a substitute session', () => {
    const accounts = new AccountRides()
    const pc = peer('pc')
    const phone = peer('phone')
    const menu = launchMenu({
      phase: 'choose', choices: ['Tempo'], workouts: 'enabled',
      cards: [{ kind: 'today', cover: 'today', detail: '30 min' }],
    })
    expect(menu).toBeDefined()
    accounts.join('a', pc as unknown as Socket, true, 'Home', menu)
    accounts.join('a', phone as unknown as Socket, false, '')
    phone.emit('launchWorkout', 'pc', 0, 'threshold', 'erg')
    expect(pc.volatile.emit).not.toHaveBeenCalled()
    phone.emit('launchRace', 'pc', 0)
    expect(pc.volatile.emit).toHaveBeenCalledWith('launchRace', 0)
  })

  it('only relays workout modes to an enabled world on the same account', () => {
    const accounts = new AccountRides()
    const pc = peer('pc')
    const phone = peer('phone')
    const other = peer('other')
    const menu = launchMenu({
      phase: 'choose', choices: ['Race', 'Jura'], workouts: 'enabled',
      cards: [{ kind: 'race', cover: 'jura', detail: 'Road' }, { kind: 'free', cover: 'jura', detail: 'Open world' }],
    })!
    accounts.join('a', pc as unknown as Socket, true, 'Home', menu)
    accounts.join('b', other as unknown as Socket, false, '')
    accounts.join('a', phone as unknown as Socket, false, '')
    other.emit('launchWorkout', 'pc', 1, 'form', 'erg')
    phone.emit('launchWorkout', 'pc', 0, 'form', 'erg')
    phone.emit('launchWorkout', 'pc', 1, 'form', 'invalid')
    phone.emit('launchWorkout', 'pc', 1, {}, 'pacer')
    phone.emit('launchWorkout', 'pc', 2, 'form', 'group')
    expect(pc.volatile.emit).not.toHaveBeenCalled()
    phone.emit('launchWorkout', 'pc', 1, 'form', 'group')
    expect(pc.volatile.emit).toHaveBeenCalledWith('launchWorkout', 1, 'form', 'group')
    menu.workouts = 'needsFtp'
    phone.emit('launchWorkout', 'pc', 1, 'form', 'erg')
    expect(pc.volatile.emit).toHaveBeenCalledTimes(1)
  })

  it('keeps launches scoped to idle phones, current menus and the same account', () => {
    const accounts = new AccountRides()
    const pc = peer('pc')
    const phone = peer('phone')
    const other = peer('other')
    const host = peer('ride')
    const status = jest.fn()
    phone.on('status', status)
    accounts.join('a', pc as unknown as Socket, true, 'Home', { phase: 'choose', choices: ['Coast'] })
    accounts.join('b', other as unknown as Socket, false, '')
    const partner = accounts.join('a', phone as unknown as Socket, false, '')
    expect(status).toHaveBeenLastCalledWith({ status: 'idle', rides: [], launchers: [
      { id: 'pc', name: 'Home', phase: 'choose', choices: ['Coast'] },
    ] })
    phone.emit('selectRide', 'pc')
    expect(partner()).toBeUndefined()
    other.emit('launchRace', 'pc', 0)
    for (const index of [-1, 1, 0.1, '0', null]) phone.emit('launchRace', 'pc', index)
    expect(pc.volatile.emit).not.toHaveBeenCalled()
    phone.emit('launchRace', 'pc', 0)
    expect(pc.volatile.emit).toHaveBeenCalledWith('launchRace', 0)
    accounts.join('a', host as unknown as Socket, true, 'Live')
    expect(partner()).toBe(host)
    phone.emit('launchRace', 'pc', 0)
    host.emit('disconnect')
    pc.emit('disconnect')
    phone.emit('launchRace', 'pc', 0)
    expect(pc.volatile.emit).toHaveBeenCalledTimes(1)
  })
})

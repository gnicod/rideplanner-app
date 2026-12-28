import { expect, it } from 'vitest'
import { finaleCall } from './finale-call'

it('calls the kilometre on the rider crossing, even if the leader is gone', () => {
  expect(finaleCall(1100, 1099, 901, [{ d: 1001 }], false)).toBeNull()
  expect(finaleCall(1001, 1000, 1000, [{ d: 1100 }], false)).toBe('flammeRouge')
  expect(finaleCall(1001, 999, 1001, [{ d: 1010 }], false)).toBe('fight')
  expect(finaleCall(1000, 999, 1001, [], false)).toBeNull()
})

it('only calls for the win once, in striking distance during a road race', () => {
  expect(finaleCall(181, 179, 1821, [{ d: 1825 }], false)).toBe('launch')
  expect(finaleCall(180, 179, 1821, [], false)).toBeNull()
  expect(finaleCall(181, 179, 1821, [{ d: 1900 }], false)).toBeNull()
  expect(finaleCall(181, 179, 1821, [], true)).toBeNull()
  expect(finaleCall(181, 0, 2000, [], false)).toBeNull()
})

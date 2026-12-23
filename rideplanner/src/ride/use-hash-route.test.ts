import { expect, it } from 'vitest'
import { hrefFor, menuPages, parseHash } from './use-hash-route'

it('round trips the menu pages and existing bookmarks', () => {
  for (const page of [...menuPages, 'worlds', 'routes', 'races', 'coach', 'workouts', 'progress', 'activities', 'training', 'recovery', 'performance'] as const) {
    const route = { name: 'home', page } as const
    expect(parseHash(hrefFor(route))).toEqual(route)
  }
  expect(parseHash('#/garage')).toEqual({ name: 'garage' })
  expect(parseHash('#/setup')).toEqual({ name: 'garage' })
  expect(parseHash('#/history')).toEqual({ name: 'home', page: 'progress' })
  expect(parseHash('#/around/alps')).toEqual({ name: 'around', start: 'alps' })
  expect(parseHash('#/race/abc/stage/2')).toEqual({ name: 'stage', id: 'abc', n: 2 })
})

import { Group } from 'three'
import { expect, it } from 'vitest'
import { raceTraffic } from './race-traffic'

it('hides ambient traffic for the race and restores only previously visible vehicles', () => {
  const scene = new Group()
  const town = new Group()
  const car = new Group()
  const hidden = new Group()
  const convoy = new Group()
  car.userData.kind = hidden.userData.kind = 'traffic'
  hidden.visible = false
  town.add(car)
  scene.add(town, hidden, convoy)
  const racing = raceTraffic(scene)
  racing(true)
  racing(true)
  expect(car.visible).toBe(false)
  expect(convoy.visible).toBe(true)
  racing(false)
  expect(car.visible).toBe(true)
  expect(hidden.visible).toBe(false)
})

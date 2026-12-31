import { Group, Scene } from 'three'
import { it, expect } from 'vitest'
import { raceRoadClosed, raceRoadVisibility } from './race-road'
import { lapsToGo } from './race-props-scene'

it('closes the road at race selection, even without a field, and reopens for training', () => {
  const provider = () => null
  let racing = true
  const requested = () => racing
  expect(raceRoadClosed(requested, null, null)).toBe(true)
  racing = false
  expect(raceRoadClosed(requested, provider, null)).toBe(false)
  expect(raceRoadClosed(requested, null, provider)).toBe(true)
  expect(raceRoadClosed(undefined, provider, null)).toBe(true)
  expect(raceRoadClosed(undefined, null, null, true)).toBe(true)
  expect(raceRoadClosed(undefined, null, null)).toBe(false)
})

it('only hides civilian traffic and restores its previous visibility', () => {
  const scene = new Scene()
  const traffic = new Group(), hidden = new Group(), cyclists = new Group(), bike = new Group()
  const peloton = new Group(), moto = new Group(), fans = new Group()
  traffic.userData.kind = hidden.userData.kind = 'traffic'
  hidden.visible = false
  cyclists.name = bike.userData.kind = 'cyclists'
  cyclists.add(bike)
  peloton.userData.kind = 'racers'
  moto.userData.kind = 'race-props'
  fans.name = 'race-supporters'
  scene.add(traffic, hidden, cyclists, peloton, moto, fans)
  const close = raceRoadVisibility(scene)
  for(const on of [true,true,false,true,false]) {
    close(on)
    expect(traffic.visible).toBe(!on)
    expect(cyclists.visible).toBe(!on)
    expect(hidden.visible).toBe(false)
    expect(peloton.visible && moto.visible && fans.visible).toBe(true)
  }
})

it('counts two laps at the first line crossing and shows the finish on the final approach', () => {
  expect(lapsToGo(9600, undefined, 0)).toBe(0)
  expect([0,7200,7203,8400,8403,9599,9600].map(m => lapsToGo(9600,1200,m))).toEqual([2,2,1,1,0,0,0])
})

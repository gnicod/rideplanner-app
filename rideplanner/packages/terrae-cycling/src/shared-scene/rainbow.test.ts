import { Color, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { RAINBOW } from '../engine/jerseys'
import { rainbowBand } from './rainbow'

it('wraps every colour around the full torso in shoulder-to-waist order', () => {
  const geo = rainbowBand(new Vector3(),new Vector3(0,5,0),1,1)
  const position = geo.getAttribute('position')
  const colour = geo.getAttribute('color')
  const rows = new Set<string>()
  for (let i=0; i<position.count; i+=3) {
    const y = Math.floor((position.getY(i)+position.getY(i+1)+position.getY(i+2))/3)
    const hex = '#' + new Color().fromBufferAttribute(colour,i).getHexString()
    expect(hex).toBe(RAINBOW[4-y])
    rows.add(hex)
  }
  expect(rows.size).toBe(5)
  geo.dispose()
})

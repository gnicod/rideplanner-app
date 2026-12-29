import { Color, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { NATIONAL_KITS, RAINBOW, type Nation } from '../engine/jerseys'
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

it('uses the national palette on both champion sleeves and former champions’ cuffs', () => {
  for (const nation of Object.keys(NATIONAL_KITS) as Nation[]) {
    for (const style of ['national','cuffs'] as const) {
      const geo = rainbowBand(new Vector3(),new Vector3(0,3,0),1,1,1,`${style}-${nation}`)
      const colour = geo.getAttribute('color')
      const colours = new Set<string>()
      for (let i=0; i<colour.count; i++) colours.add('#' + new Color().fromBufferAttribute(colour,i).getHexString())
      expect(colours).toEqual(new Set(NATIONAL_KITS[nation].slice(1)))
      geo.dispose()
    }
  }
})

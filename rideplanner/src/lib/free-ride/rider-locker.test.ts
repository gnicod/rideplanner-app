import { expect, it } from 'vitest'
import { savedKit } from './passport'
import { equipPiece } from './rider-locker'

it('keeps bike parts independent of each other and the rider kit without requiring exploration', () => {
  const values = new Map<string, string>()
  const device = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
  }
  expect(equipPiece(device, 'helmet', { variant: 0, tone: 'gold' })).toBe(true)
  expect(equipPiece(device, 'frame', { variant: 1, tone: 'ocean' })).toBe(true)
  expect(equipPiece(device, 'rims', { variant: 2 })).toBe(true)
  expect(equipPiece(device, 'cockpit', { variant: 2, tone: 'mint' })).toBe(true)
  expect(savedKit(device)?.equipment).toMatchObject({
    helmet: { variant: 0, tone: 'gold' },
    frame: { variant: 1, tone: 'ocean' },
    rims: { variant: 2 },
    cockpit: { variant: 2, tone: 'mint' },
  })
  expect(equipPiece(device, 'frame', { variant: 0, geometry: 'compact' })).toBe(true)
  expect(savedKit(device)?.equipment?.frame?.geometry).toBe('compact')
  expect(equipPiece(device, 'frame', { variant: 0 })).toBe(true)
  expect(savedKit(device)?.equipment?.frame).toBeUndefined()
  expect(savedKit(device)?.equipment?.cockpit?.variant).toBe(2)
})

it('validates each catalogue separately and restores the new bike options', () => {
  let saved: string | null = null
  const device = {
    getItem: () => saved,
    setItem: (_key: string, value: string) => { saved = value },
  }
  for (const variant of [3, 4]) {
    const piece = { variant, tone: 'ocean' } as const
    expect(equipPiece(device, 'cockpit', piece)).toBe(true)
    expect(equipPiece(device, 'helmet', piece)).toBe(false)
    expect(equipPiece(device, 'frame', piece)).toBe(true)
    expect(savedKit(device)?.equipment?.frame).toEqual(piece)
    expect(savedKit(device)?.equipment?.cockpit).toEqual(piece)
  }
  expect(equipPiece(device, 'cockpit', { variant: 5 })).toBe(false)
  expect(equipPiece(device, 'rims', { variant: 5 })).toBe(true)
  expect(savedKit(device)?.equipment?.rims?.variant).toBe(5)
  for (const variant of [-1, 1.5, 6]) expect(equipPiece(device, 'rims', { variant })).toBe(false)
})

it('keeps pro frame choices and their fit after reloading the kit', () => {
  const values = new Map<string, string>()
  const device = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
  }
  for (const variant of [5, 6, 7, 8]) {
    const frame = { variant, geometry: 'level', tone: 'ocean' } as const
    expect(equipPiece(device, 'frame', frame)).toBe(true)
    expect(savedKit(device)?.equipment?.frame).toEqual(frame)
  }
  expect(equipPiece(device, 'frame', { variant: 9 })).toBe(false)
})

it('keeps time trial paint and models independent from road equipment', () => {
  const values = new Map<string, string>()
  const device = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
  }
  const road = { variant: 6, tone: 'gold' } as const
  const tt = { variant: 2, tone: 'coral' } as const
  expect(equipPiece(device, 'frame', road)).toBe(true)
  for (const slot of ['ttFrame', 'ttWheels', 'ttBars', 'ttHelmet'] as const) {
    expect(equipPiece(device, slot, tt)).toBe(true)
    expect(equipPiece(device, slot, { variant: 3 })).toBe(false)
  }
  expect(savedKit(device)?.equipment).toMatchObject({
    frame: road, ttFrame: tt, ttWheels: tt, ttBars: tt, ttHelmet: tt,
  })
})

it('applies rainbow paint independently and restores the underlying colours on expiry', () => {
  const data = new Map<string,string>()
  const device = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value) },
  }
  const paint = { variant: 0, tone: 'ocean' as const, rainbow: true }
  expect(equipPiece(device, 'helmet', paint)).toBe(false)
  for (const slot of ['frame','helmet','shoes','ttFrame'] as const) expect(equipPiece(device, slot, paint, true)).toBe(true)
  for (const slot of ['frame','helmet','shoes','ttFrame'] as const) {
    expect(savedKit(device, true)?.equipment?.[slot]).toEqual(paint)
    expect(savedKit(device)?.equipment?.[slot]).toEqual({ variant: 0, tone: 'ocean' })
  }
})

it('checks the country on national paint and expires each championship independently', () => {
  const data = new Map<string,string>()
  const device = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value) },
  }
  const paint = { variant:0, tone:'ocean', national:'IT' } as const
  expect(equipPiece(device,'helmet',paint,true,'ES')).toBe(false)
  expect(equipPiece(device,'helmet',paint,false,'IT')).toBe(true)
  expect(equipPiece(device,'frame',{variant:0,rainbow:true},true,'IT')).toBe(true)
  expect(savedKit(device,false,'IT')?.equipment?.helmet).toEqual(paint)
  expect(savedKit(device,true,'ES')?.equipment?.helmet).toEqual({variant:0,tone:'ocean'})
  expect(savedKit(device,true)?.equipment?.frame?.rainbow).toBe(true)
  expect(savedKit(device,false,'IT')?.equipment?.frame?.rainbow).toBeUndefined()
})

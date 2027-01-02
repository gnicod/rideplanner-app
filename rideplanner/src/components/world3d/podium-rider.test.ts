import { RIDER_PAINT } from '../../../packages/terrae-cycling/riding'
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { jerseyColours, RAINBOW } from '../../../packages/terrae-cycling/jerseys'
import { podiumKit, podiumRider } from './podium-rider'

it('uses the riding kit, preserving the Tour and Giro classifications and champion bands', () => {
  const personal = { body: '#654321', band: '#abcdef' }
  const team = { primary: '#123456', secondary: '#fedcba' }
  expect(podiumKit(null, 'tour', personal)).toEqual(personal)
  expect(podiumKit(null, 'tour', personal, team)).toEqual({ body: team.primary, band: team.secondary })
  expect(podiumKit(null, 'tour', personal, team, '#fff', RAINBOW).stripes).toEqual(RAINBOW)
  for (const race of ['tour', 'giro'] as const) {
    for (const jersey of ['yellow', 'green', 'polka', 'white'] as const) {
      const kit = podiumKit(jersey, race, personal, team)
      const dots = race === 'tour' && jersey === 'polka'
      expect(!!kit.dots).toBe(dots)
      expect(dots ? kit.band : kit.body).toBe(jerseyColours(race)[jersey])
    }
  }
})

it('grounds the shoes on each step and fits all three poses into their lanes on a turned podium', () => {
  for (const position of [1, 2, 3]) {
    const mesh = { p: [] as number[], c: [] as number[] }
    const kit = podiumKit(position === 1 ? 'polka' : 'yellow', 'tour')
    podiumRider(mesh, new Vector3(15, 20, -40), 0, 1, position, kit)
    const xs = mesh.p.filter((_, i) => i % 3 === 0)
    const ys = mesh.p.filter((_, i) => i % 3 === 1)
    expect(mesh.p.length).toBe(mesh.c.length)
    expect(mesh.p.length % 9).toBe(0)
    expect(mesh.p.length / 9).toBeLessThan(4500)
    expect(mesh.p.every(Number.isFinite)).toBe(true)
    expect(Math.min(...ys)).toBe(20)
    expect(Math.max(...ys)).toBeLessThan(22.2)
    expect(Math.max(...ys)).toBeGreaterThan(position === 1 ? 22 : 21.7)
    expect(Math.max(...xs) - 15).toBeLessThan(0.65)
    expect(15 - Math.min(...xs)).toBeLessThan(0.65)
    expect(mesh.c).toContain(new Color(kit.body).g)
    expect(mesh.c).toContain(new Color(kit.band).b)
  }
})

it('keeps individual cap, glasses, sock and shoe finishes when a jersey takes precedence', () => {
  const personal = {
    body: '#dd1144', band: '#132350',
    equipment: {
      helmet: { variant: 0, tone: 'gold' as const },
      shoes: { variant: 2, tone: 'mint' as const },
      socks: { variant: 1, tone: 'orchid' as const },
      glasses: { variant: 0, tone: 'ocean' as const },
    },
  }
  for (const jersey of ['yellow', 'polka', null] as const) {
    const kit = podiumKit(jersey, 'tour', personal, { primary: '#aaa', secondary: '#fff' })
    const mesh = { p: [] as number[], c: [] as number[] }
    podiumRider(mesh, new Vector3(), 1, 0, 1, kit)
    const heights = (hex: string) => {
      const col = new Color(hex)
      const ys = []
      for (let i = 0; i < mesh.c.length; i += 3) {
        if (mesh.c[i] === col.r && mesh.c[i + 1] === col.g && mesh.c[i + 2] === col.b) ys.push(mesh.p[i + 1])
      }
      return ys
    }
    for (const [hex, low, high] of [
      [RIDER_PAINT.gold, 1.64, 1.76], [RIDER_PAINT.mint, .02, .11],
      [RIDER_PAINT.orchid, .06, .26], [RIDER_PAINT.ocean, 1.56, 1.65],
    ] as const) {
      const y = heights(hex)
      expect(y.length).toBeGreaterThan(0)
      expect(Math.min(...y)).toBeGreaterThan(low)
      expect(Math.max(...y)).toBeLessThan(high)
    }
    expect(heights(kit.body).length).toBeGreaterThan(0)
  }
})

it('shows the jersey over the bib and keeps the smile on the surface of the face', () => {
  const mesh = { p: [] as number[], c: [] as number[] }
  const kit = podiumKit(null)
  const ray = new Raycaster(new Vector3(), new Vector3(-1, 0, 0))
  const material = new MeshBasicMaterial({ side: DoubleSide })
  const colour = (hex: string) => new Color(hex).getHex()
  for (const rank of [1, 2, 3]) {
    mesh.p.length = mesh.c.length = 0
    podiumRider(mesh, new Vector3(), 1, 0, rank, kit)
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(mesh.p, 3))
    const rider = new Mesh(geometry, material)
    const visible = (y: number, z: number) => {
      ray.ray.origin.set(1, y, z)
      const face = ray.intersectObject(rider, false)[0]?.face
      if (!face) throw Error('Missing podium surface')
      return new Color().fromArray(mesh.c, face.a * 3).getHex()
    }
    const hem = new Color(kit.body).multiplyScalar(.61).getHex()
    for (const z of [-.11, -.05, 0, .05, .11]) {
      expect(visible(.889, z)).toBe(hem)
      expect(visible(.915, z)).toBe(colour(kit.body))
    }
    const centre = rank === 1 ? 0 : rank === 2 ? .027 : -.027
    expect(visible(1.51, centre + .003)).toBe(colour('#602921'))
    geometry.dispose()
  }
  material.dispose()
})

import { Color, Mesh, MeshLambertMaterial } from 'three'
import { makeRider } from '../../../packages/terrae-cycling/riders'
import { afterEach, expect, it, vi } from 'vitest'
import { setOwner } from '../access'
import { readPlayerTeam, savePlayerTeam } from './player-team'
import { TEAM_KITS, buildField, type FieldConfig } from './riders'
import { createStageRace, nextStageConfig } from './stage'
import { syntheticProfile } from './profiles'
import { createRace } from './race'
import { raceProps } from './props'

const config: FieldConfig = { size: 60, difficulty: 'amateur', teammates: 2, user: { ftpW: 250, weightKg: 70 } }
const playerTeam = { name: 'Vélo Costa', kit: TEAM_KITS[5] }

afterEach(() => {
  setOwner()
  vi.unstubAllGlobals()
})

it('keeps teams separate by rider and snapshots the choice for each race', () => {
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key),
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  })
  savePlayerTeam({ ...playerTeam, name: '  Vélo Costa ' })
  expect(readPlayerTeam()).toEqual(playerTeam)
  const state = createStageRace({ ...config, playerTeam: readPlayerTeam() }, 3, 42)
  setOwner('another-rider')
  expect(readPlayerTeam()).toBeUndefined()
  setOwner()
  savePlayerTeam(undefined)
  expect(readPlayerTeam()).toBeUndefined()
  const stage = nextStageConfig(JSON.parse(JSON.stringify(state)))
  expect(stage.field?.teams[0]).toMatchObject(playerTeam)
  const race = createRace({ ...stage, jerseys: { 0: 'yellow' } }, syntheticProfile('rolling', 42, 10), 42)
  expect(raceProps(race, 0)).toMatchObject({ userKit: playerTeam.kit, userJersey: 'yellow' })
})

it('keeps the seeded competition and gives the selected kit exclusively to the player and teammates', () => {
  const original = buildField(config, 42)
  const field = buildField({ ...config, playerTeam }, 42)
  expect(field.riders).toEqual(original.riders)
  expect(field.riders.filter(r => r.team === 0)).toHaveLength(3)
  expect(field.teams[0]).toMatchObject({ ...playerTeam, isUser: true })
  expect(new Set(field.teams.map(t => t.kit.primary)).size).toBe(field.teams.length)
})

it('paints the team jersey, yields to a leader jersey and restores the personal kit', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  const rider = makeRider(opts => new MeshLambertMaterial(opts), 1, { body: '#ff0000', band: '#ffffff' })
  try {
    const torso = rider.group.getObjectByName('rider-torso') as Mesh
    const colors = torso.geometry.attributes.color
    const worn = () => {
      const result = new Set<string>()
      const c = new Color()
      for (let i = 0; i < colors.count; i++) result.add('#' + c.fromBufferAttribute(colors, i).getHexString())
      return result
    }
    rider.setJersey(null, playerTeam.kit)
    expect(worn()).toContain(playerTeam.kit.primary)
    expect(worn()).toContain(playerTeam.kit.secondary)
    rider.setJersey('yellow', playerTeam.kit)
    expect(worn()).not.toContain(playerTeam.kit.primary)
    rider.setJersey(null, playerTeam.kit)
    expect(worn()).toContain(playerTeam.kit.primary)
    rider.setJersey(null)
    expect(worn()).toContain('#ff0000')
  } finally {
    rider.dispose()
  }
})

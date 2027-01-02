import { afterEach, expect, it, vi } from 'vitest'
import { setOwner } from '../access'
import { createRace, restoreRace, serializeRace, step, type RaceConfig } from './race'
import { syntheticProfile } from './profiles'
import { raceHud } from './race-view'
import { createStageRace, nextStageConfig } from './stage'
import { debrief, direct, requestOrder, teamView } from './team-director'
import { readHierarchy, saveHierarchy } from './team-season'

const profile = syntheticProfile('flat', 3, 8)
const config: RaceConfig = { size: 20, teammates: 4, difficulty: 'amateur', user: { ftpW: 220, weightKg: 70, sprintW: 1500 } }
const race = (extra: Partial<RaceConfig> = {}) => createRace({ ...config, ...extra }, profile, 3)

afterEach(() => {
  vi.unstubAllGlobals()
  setOwner()
})

it('keeps individual races free of team orders', () => {
  expect(teamView(race({ teammates: 0 }))).toBeUndefined()
  expect(teamView(race({ format: 'itt' }))).toBeUndefined()
})

it('chooses by ability and leaves the saved stage roster intact', () => {
  const state = createStageRace({ ...config, user: { ...config.user!, sprintW: 200 } }, 3, 3)
  const r = race(nextStageConfig(state))
  expect(r.data.director!.home.leader).not.toBe(0)
  expect(state.field.teams[0].leaderId).toBe(0)
  expect(requestOrder(r, 'pace')).toBe(false)
  expect(requestOrder(r, 'work')).toBe(true)
  expect(teamView(r)?.call).toBe('pull')
})

it('assigns a real wheel and resumes an active order deterministically', () => {
  const r = race()
  expect(requestOrder(r, 'protect')).toBe(true)
  step(r, 1, 200)
  const wheel = r.data.director!.wheel!
  expect(r.data.riders[wheel]).toMatchObject({ intent: 'escort', target: 0 })
  expect(teamView(r)).toMatchObject({ call: 'wheel', name: r.data.field.riders[wheel].name })
  const resumed = restoreRace(serializeRace(r), profile)
  for (let i = 0; i < 80; i++) {
    step(r, 1, 190)
    step(resumed, 1, 190)
  }
  expect(serializeRace(resumed)).toEqual(serializeRace(r))
})

it('changes captain only after sustained trouble and never drives the user', () => {
  const r = race()
  const ds = r.data.director!
  r.data.riders[0].bat.wbal = 0
  for (let i = 0; i < 24; i++) {
    r.data.t = 110 + i
    direct(r, [])
  }
  expect(ds.home.leader).toBe(0)
  r.data.t++
  direct(r, [])
  expect(ds.home.leader).not.toBe(0)
  expect(r.data.riders[0].intent).toBe('sit')
  expect(ds.role).toBe('helper')
})

it('protects yellow, carries team wins and refuses to abandon GC', () => {
  const state = createStageRace(config, 3, 3)
  state.done = 1
  state.winners = [1]
  state.gcTime[0] = -10
  const r = race(nextStageConfig(state))
  expect(teamView(r)).toMatchObject({ gc: true, tour: { stage: 2, total: 3, wins: 1 } })
  expect(requestOrder(r, 'work')).toBe(false)
})

it('gives credit for sheltering even in a losing team', () => {
  const r = race()
  requestOrder(r, 'work')
  const ds = r.data.director!
  const leader = r.data.riders[ds.home.leader]
  leader.draftSource = 0
  leader.draft = .7
  for (let i = 0; i < 65; i++) {
    r.data.t++
    direct(r, [])
  }
  const report = debrief(r, [5,6,7,8,9,10,11,12,13,14,15,leader.id,0])!
  expect(report.shelter).toBe(65)
  expect(report.rating).toBeGreaterThan(7)
  expect(report.hierarchy.trust).toBeGreaterThan(50)
})

it('sends a satellite and brings them back for an uphill captain in difficulty', () => {
  const r = race()
  r.data.t = 900
  expect(requestOrder(r,'send')).toBe(true)
  const sat = r.data.riders[r.data.director!.home.satellite!]
  expect(sat.intent).toBe('attack')
  sat.d = 70
  r.data.riders[0].bat.blown = true
  direct(r, [])
  expect(sat).toMatchObject({ intent: 'escort', target: 0 })
})

it('paces through an AI rider and respects a manual player effort', () => {
  const r = race()
  expect(requestOrder(r,'pace')).toBe(true)
  direct(r, [])
  const g = r.data.groups[0]
  expect(g.pace).toBeGreaterThan(1)
  expect(r.data.riders[g.pullerId].intent).toBe('pull')
  expect(r.data.riders[0].intent).toBe('sit')
})

it('isolates season hierarchy by account and year', () => {
  const map = new Map<string,string>()
  vi.stubGlobal('localStorage', { getItem: map.get.bind(map), setItem: map.set.bind(map) })
  setOwner('a')
  saveHierarchy(2026, { trust: 78, captain: 'ucr-mate-1' })
  expect(readHierarchy(2026)?.trust).toBe(78)
  expect(readHierarchy(2027)).toBeUndefined()
  setOwner('b')
  expect(readHierarchy(2026)).toBeUndefined()
})

it('lets season trust decide a close selection without outranking a specialist', () => {
  const field = race().data.field
  for (const p of field.riders.filter(p => p.team === 0)) {
    p.sprintW = p.id === 0 ? 900 : 950
    p.form = 0
  }
  expect(race({ field, hierarchy: { trust: 45 } }).data.director!.home.leader).not.toBe(0)
  expect(race({ field, hierarchy: { trust: 80 } }).data.director!.home.leader).toBe(0)
  field.riders[2].sprintW = 1400
  expect(race({ field, hierarchy: { trust: 100 } }).data.director!.home.leader).toBe(2)
})

it('leads out a selected teammate instead of always sprinting for the player', () => {
  const r = race({ user: { ...config.user!, sprintW: 200 } })
  const id = r.data.director!.home.leader
  expect(id).not.toBe(0)
  for (const m of r.data.riders) m.d += 6800
  step(r, 1, 200)
  expect(r.data.riders[id].intent).toBe('train')
  expect(r.data.riders[0].intent).toBe('sit')
  expect(r.data.director!.home.ids.some(i => r.data.riders[i].intent === 'leadout')).toBe(true)
})

it('marks a rival captain and refuses to chase its own break', () => {
  const r = race()
  const { groups, riders, director } = r.data
  const rival = director!.plans.find(p => p.team !== director!.home.team)!
  const g = groups[0]
  r.data.t = 32
  g.lastAttackerId = rival.leader
  g.lastAttackT = r.data.t
  direct(r, [])
  const mark = director!.home.ids.map(id => riders[id]).find(m => m.intent === 'follow')!
  expect(mark.target).toBe(rival.leader)
  mark.group = 2
  mark.d = 90
  expect(requestOrder(r, 'pace')).toBe(false)
})

it('allows a strong helper to take the lead', () => {
  const r = race({ user: { ...config.user!, sprintW: 200 } })
  r.data.riders[0].d = 65
  expect(requestOrder(r, 'strong')).toBe(true)
  expect(r.data.director?.home.leader).toBe(0)
})

it('keeps the original ride goals when the director changes the player’s role', () => {
  const r = race()
  const original = raceHud(r)!.goals
  expect(requestOrder(r, 'work')).toBe(true)
  const hud = raceHud(r)!
  expect(hud.team?.call).toBe('pull')
  expect(hud.goals).toEqual(original)
  expect(hud.goals?.map(goal => goal.key)).not.toContain('support')
})

it.each([
  ['mate escapes', 'sit'],
  ['player escapes', 'free'],
  ['captain goes clear', 'recover'],
  ['player cracks', 'recover'],
] as const)('ends a pull immediately when %s and gives just one correction', (move, call) => {
  const r = race()
  r.data.t = 400
  expect(requestOrder(r, 'work')).toBe(true)
  const { director, riders, userId } = r.data
  const ds = director!
  const { leader, ids } = ds.home
  const mate = ids.find(id => id !== leader && id !== userId)!
  expect(ds.call).toBe('pull')
  const serial = ds.serial
  const player = riders[userId]
  const intent = player.intent
  if (move === 'player cracks') player.bat.blown = true
  else {
    const id = move === 'mate escapes' ? mate : move === 'player escapes' ? userId : leader
    const front = { ...r.data.groups[0], id: 700, members: [id] }
    r.data.groups[0].members = r.data.groups[0].members.filter(m => m !== id)
    r.data.groups.unshift(front)
    r.groupById.set(front.id, front)
    riders[id].group = front.id
    riders[id].d += 50
  }
  for (let second = 1; second <= 5; second++) {
    r.data.t++
    direct(r, [])
    expect(ds).toMatchObject({ workUntil: 0, call, serial: serial + 1 })
    expect(player.intent).toBe(intent)
  }
  expect(ds.restUntil).toBeGreaterThan(r.data.t)
})

it('does not put the player to work against a teammate who is already clear', () => {
  const r = race()
  const ds = r.data.director!
  r.data.t = 200
  expect(requestOrder(r, 'work')).toBe(true)
  const mate = ds.home.ids.find(id => id !== ds.home.leader && id !== r.data.userId)!
  r.data.riders[mate].group = 700
  r.data.riders[mate].d = 100
  r.data.t += 15
  expect(requestOrder(r, 'work')).toBe(true)
  expect(ds).toMatchObject({ workUntil: 0, call: 'sit' })
})

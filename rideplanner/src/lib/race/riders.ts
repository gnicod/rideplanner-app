// The field: AI riders built around the user's FTP and weight, a difficulty preset and a
// personality mix, with seeded fictional names and team kits. No rubber-banding later:
// fairness comes from this setup and the hidden form of the day.

import { presetOf, type RaceDifficulty } from './difficulty'
import { gauss, makeRng, next, pick, range, shuffle, type Rng } from './rng'

export type Personality = 'climber' | 'sprinter' | 'rouleur' | 'puncheur' | 'baroudeur' | 'diesel' | 'domestique' | 'opportunist'

export const PERSONALITIES: Personality[] = ['climber', 'sprinter', 'rouleur', 'puncheur', 'baroudeur', 'diesel', 'domestique', 'opportunist']

/** Decision weights: how a personality races. Not a script, just how likely each move is */
export interface Traits {
  /** Overall urge to attack */
  attack: number
  /** Attack multipliers by terrain: steep climb (≥ 6 %), short punchy climb near its top, flat or rolling */
  climb: number
  punch: number
  flat: number
  /** Attack multipliers by race moment: the first 40 % of the race, the last 10 km */
  early: number
  finale: number
  /** Jump on a move in the group */
  follow: number
  /** Take turns on the front */
  pull: number
  /** Go across to a group up the road */
  bridge: number
  /** Contest a sprint line */
  sprint: number
  /** Fight for the front before climbs and the finale */
  positioning: number
  /** Battery share at which the rider sits up instead of digging deeper */
  letGo: number
}

export const TRAITS: Record<Personality, Traits> = {
  climber: { attack: 1, climb: 3, punch: 0.8, flat: 0.1, early: 0.3, finale: 1.2, follow: 0.6, pull: 0.4, bridge: 0.6, sprint: 0.2, positioning: 0.8, letGo: 0.06 },
  sprinter: { attack: 0.15, climb: 0, punch: 0.2, flat: 0.3, early: 0.1, finale: 0.5, follow: 0.4, pull: 0.1, bridge: 0.2, sprint: 1, positioning: 1, letGo: 0.15 },
  rouleur: { attack: 0.7, climb: 0.3, punch: 0.5, flat: 1.4, early: 1, finale: 1.2, follow: 0.7, pull: 1.2, bridge: 1, sprint: 0.4, positioning: 0.6, letGo: 0.08 },
  puncheur: { attack: 1, climb: 0.9, punch: 3, flat: 0.4, early: 0.4, finale: 1.6, follow: 0.9, pull: 0.5, bridge: 0.8, sprint: 0.6, positioning: 0.9, letGo: 0.06 },
  baroudeur: { attack: 1.6, climb: 0.6, punch: 0.8, flat: 1.4, early: 3, finale: 0.8, follow: 0.9, pull: 1.3, bridge: 1.4, sprint: 0.3, positioning: 0.5, letGo: 0.04 },
  diesel: { attack: 0.08, climb: 0.3, punch: 0.1, flat: 0.5, early: 0.2, finale: 0.3, follow: 0.15, pull: 1.4, bridge: 0.5, sprint: 0.1, positioning: 0.3, letGo: 0.3 },
  domestique: { attack: 0.1, climb: 0.2, punch: 0.2, flat: 0.4, early: 0.5, finale: 0.1, follow: 0.3, pull: 1.6, bridge: 0.2, sprint: 0.05, positioning: 0.3, letGo: 0.2 },
  opportunist: { attack: 0.6, climb: 0.6, punch: 1.2, flat: 0.8, early: 0.6, finale: 1.4, follow: 1.6, pull: 0.3, bridge: 1, sprint: 0.6, positioning: 0.9, letGo: 0.07 },
}

/** Physique by personality: W/kg multiplier, weight range, CdA, W′, sprint (W/kg peak), refill, descending skill */
export interface Physique {
  wkg: number
  kg: [number, number]
  cda: number
  wPrime: number
  sprintWkg: number
  refill: number
  cpShare: number
  /** CP lost per hour-at-CP of work done: how a long day wears the rider down */
  fatigue: number
  /** Cornering & descending confidence multiplier (~1.0 average) */
  descent: number
}

export const PHYSIQUE: Record<Personality, Physique> = {
  climber: { wkg: 1.09, kg: [55, 64], cda: 0.3, wPrime: 15_000, sprintWkg: 15, refill: 1.05, cpShare: 1.02, fatigue: 0.05, descent: 0.98 },
  sprinter: { wkg: 0.92, kg: [72, 82], cda: 0.33, wPrime: 25_000, sprintWkg: 20, refill: 1, cpShare: 1, fatigue: 0.06, descent: 0.96 },
  rouleur: { wkg: 0.97, kg: [72, 82], cda: 0.31, wPrime: 20_000, sprintWkg: 14.8, refill: 1.05, cpShare: 1.02, fatigue: 0.035, descent: 1.02 },
  puncheur: { wkg: 1.02, kg: [62, 70], cda: 0.31, wPrime: 24_000, sprintWkg: 18, refill: 1, cpShare: 1, fatigue: 0.05, descent: 1.05 },
  baroudeur: { wkg: 0.99, kg: [65, 74], cda: 0.31, wPrime: 20_000, sprintWkg: 16, refill: 1.3, cpShare: 1.01, fatigue: 0.035, descent: 1.06 },
  diesel: { wkg: 1.0, kg: [68, 78], cda: 0.31, wPrime: 13_000, sprintWkg: 13.5, refill: 1.15, cpShare: 1.04, fatigue: 0.025, descent: 0.97 },
  domestique: { wkg: 0.97, kg: [64, 76], cda: 0.31, wPrime: 18_000, sprintWkg: 15, refill: 1.05, cpShare: 1.01, fatigue: 0.045, descent: 1.0 },
  opportunist: { wkg: 0.99, kg: [64, 74], cda: 0.31, wPrime: 21_000, sprintWkg: 17, refill: 1, cpShare: 1, fatigue: 0.05, descent: 1.04 },
}

export type Difficulty = 'cyclo' | 'amateur' | 'pro' | 'custom'

export interface DifficultySpec {
  /** Field FTP (W/kg) as a share of the user's: low and high end */
  minShare: number
  maxShare: number
  /** Battery size multiplier */
  wPrimeScale: number
}

export const DIFFICULTY: Record<Exclude<Difficulty, 'custom'>, DifficultySpec> = {
  cyclo: { minShare: 0.8, maxShare: 1.05, wPrimeScale: 0.9 },
  amateur: { minShare: 0.9, maxShare: 1.05, wPrimeScale: 1 },
  pro: { minShare: 1, maxShare: 1.15, wPrimeScale: 1.15 },
}

export type PersonalityMix = 'balanced' | 'climbers' | 'sprinters' | 'chaos'

export const MIX: Record<PersonalityMix, Record<Personality, number>> = {
  balanced: { climber: 2, sprinter: 1.5, rouleur: 2, puncheur: 1.5, baroudeur: 1.2, diesel: 1, domestique: 3, opportunist: 1.2 },
  climbers: { climber: 4, sprinter: 0.7, rouleur: 1.5, puncheur: 2, baroudeur: 1, diesel: 1, domestique: 3, opportunist: 1 },
  sprinters: { climber: 1, sprinter: 3.5, rouleur: 2.5, puncheur: 1, baroudeur: 1, diesel: 1, domestique: 3, opportunist: 1 },
  chaos: { climber: 1.5, sprinter: 1, rouleur: 1.5, puncheur: 2, baroudeur: 3.5, diesel: 0.5, domestique: 1, opportunist: 3 },
}

export interface UserSetup {
  ftpW: number
  weightKg: number
  name?: string
  /** Drag area, m² (0.32 hoods by default) */
  cda?: number
  /** Battery, J (20 kJ by default) */
  wPrimeJ?: number
  /** 5–10 s peak, W (3.5× FTP by default, about an amateur's 5 s power) */
  sprintW?: number
  /** Counts for the young rider's jersey */
  young?: boolean
}

export interface FieldConfig {
  nationality?: import('./season-roster').NationalityCode
  worldField?: import('./championships').NationalField
  /** Riders in the race, the user included (20, 40 or 60) */
  size: number
  difficulty: Difficulty
  /**
   * The race difficulty (difficulty.ts): Easy, Normal, Hard or Pro. When set it replaces the
   * band above (a race made before difficulties has none and keeps its band, tactics as Normal)
   */
  tier?: RaceDifficulty
  /** Custom difficulty (difficulty 'custom') */
  custom?: DifficultySpec
  mix?: PersonalityMix
  /** The user, or null for a race of AI riders only (balance runs) */
  user: UserSetup | null
  /** AI team-mates riding for the user (0–4) */
  teammates?: number
  /** Reserve a different group of teammates for simultaneous season races. */
  teammateOffset?: number
  playerTeam?: PlayerTeam
  /** Started without an FTP: opponents adapt to the user's pace and FTP is calculated at finish */
  adaptive?: boolean
  learned?: boolean
  /** When set, draw the field from the deterministic UCR seasonal roster for this year */
  seasonYear?: number
  /** Timestamp (ms) used to evaluate deterministic seasonal form in buildSeasonField */
  raceDateMs?: number
  previousOpponents?: string[]
  /** Calendar races reserve a place for each season team before filling support roles. */
  fullTeamField?: boolean
}

export type Role = 'leader' | 'domestique' | 'free'

export interface RiderProfile {
  id: number
  name: string
  nickname: string
  team: number
  personality: Personality
  role: Role
  ftpWkg: number
  weightKg: number
  cda: number
  /** Critical power, W */
  cp: number
  wPrimeJ: number
  sprintW: number
  /** Battery refill multiplier */
  refill: number
  /** CP lost per hour-at-CP of work done */
  fatigue: number
  /** Cornering & descending skill multiplier (~1.0 average) */
  descent: number
  /** Hidden form of the day, ±3 % on power */
  form: number
  age: number
  isUser: boolean
  /** Marks the user and answers the user's attacks */
  rival: boolean
  /** Persistent UCR seasonal roster identifier (e.g. 'ucr-01', 'user') */
  rosterId?: string
  /** ISO 2-letter nationality code (e.g. 'FR', 'IT', 'ES') */
  nationality?: string
  /** 3-letter UCI-style team code (e.g. 'JUR', 'DOL') */
  teamCode?: string
}

export interface TeamKit {
  primary: string
  secondary: string
}

export interface Team {
  id: number
  name: string
  kit: TeamKit
  /** The rider the team works for */
  leaderId: number
  /** True for the user's team */
  isUser: boolean
}

export type PlayerTeam = Pick<Team, 'name' | 'kit'>

export interface Field {
  riders: RiderProfile[]
  teams: Team[]
}

const FIRST = ['Lucas', 'Hugo', 'Mathis', 'Enzo', 'Bastien', 'Rémi', 'Julien', 'Thibaut', 'Loïc', 'Maxime', 'Antoine', 'Quentin', 'Pablo', 'Iker', 'Mikel', 'Unai', 'Javier', 'Diego', 'Matteo', 'Lorenzo', 'Davide', 'Pietro', 'Jens', 'Wout', 'Arne', 'Stijn', 'Ruben', 'Jonas', 'Mads', 'Emil', 'Felix', 'Tobias', 'Oskar', 'Tom', 'Owen', 'Callum', 'Nairo', 'Andrés', 'Mateo', 'Joaquín', 'Kasper', 'Lars', 'Yannick', 'Florian', 'Kévin', 'Valentin', 'Gaëtan', 'Nils']
const LAST = ['Marchand', 'Lefèvre', 'Garnier', 'Rousseau', 'Faure', 'Chevalier', 'Perrin', 'Boyer', 'Gauthier', 'Morel', 'Leclerc', 'Roche', 'Aubert', 'Vidal', 'Etxeberria', 'Arregi', 'Olano', 'Iriarte', 'Zubiri', 'Castaño', 'Ferraro', 'Colombo', 'Rinaldi', 'Galli', 'Bellini', 'Moretti', 'Van Daele', 'De Smet', 'Peeters', 'Claes', 'Willems', 'Maes', 'Jansen', 'Visser', 'Holm', 'Lund', 'Brandt', 'Keller', 'Hughes', 'Price', 'Quintero', 'Ospina', 'Cárdenas', 'Duarte', 'Lemaire', 'Barbier', 'Picard', 'Renaud', 'Arnaud', 'Collet', 'Mercier', 'Tissot']
export const NICK: Record<Personality, string[]> = {
  climber: ['the Goat', 'Featherweight', 'Eagle', 'the Chamois'],
  sprinter: ['the Rocket', 'Bullet', 'the Locomotive', 'Turbo'],
  rouleur: ['the Engine', 'Big Diesel', 'the Tractor', 'Metronome'],
  puncheur: ['the Puncher', 'Kick', 'the Hornet', 'Dynamite'],
  baroudeur: ['the Fugitive', 'Breakaway Kid', 'the Pirate', 'Kamikaze'],
  diesel: ['the Clock', 'Steady', 'the Barge', 'Old Iron'],
  domestique: ['the Worker', 'Water Carrier', 'the Shield', 'Loyal'],
  opportunist: ['the Fox', 'Shadow', 'the Weasel', 'Sly'],
}
const TEAM_A = ['Vélo', 'Team', 'Equipo', 'Squadra', 'Ciclo', 'Groupe', 'Racing', 'Union']
const TEAM_B = ['Arvor', 'Jura', 'Cantabria', 'Dolomiti', 'Ardenne', 'Vosges', 'Navarra', 'Brabant', 'Morvan', 'Asturias', 'Piemonte', 'Flandria', 'Cévennes', 'Aragón', 'Limousin', 'Toscana']
export const TEAM_KITS: readonly TeamKit[] = [
  { primary: '#d7263d', secondary: '#ffffff' }, { primary: '#1b4f9c', secondary: '#f5c400' }, { primary: '#0b8a5f', secondary: '#ffffff' },
  { primary: '#111111', secondary: '#e8e8e8' }, { primary: '#f28c28', secondary: '#1d1d1d' }, { primary: '#6a2c91', secondary: '#9fe3ff' },
  { primary: '#00a6c8', secondary: '#0b2545' }, { primary: '#ffd400', secondary: '#1a1a1a' }, { primary: '#8c1c13', secondary: '#f2d0a4' },
  { primary: '#4caf50', secondary: '#0d3b0d' }, { primary: '#e83e8c', secondary: '#2b2b2b' }, { primary: '#7f8c8d', secondary: '#c0392b' },
]

function teamCount(size: number): number {
  // Small fields still get a few kits on the road: 10 riders, 3 teams; 20, 5; 40, 10
  return Math.max(3, Math.min(TEAM_KITS.length, Math.round(size / 4)))
}

/** Seeded fictional team names and kits, one per team */
function makeTeams(r: Rng, n: number): Omit<Team, 'leaderId' | 'isUser'>[] {
  const kits = shuffle(r, TEAM_KITS.slice())
  const places = shuffle(r, TEAM_B.slice())
  return Array.from({ length: n }, (_, id) => ({ id, name: `${pick(r, TEAM_A)} ${places[id % places.length]}`, kit: kits[id % kits.length] }))
}

function personalityFor(r: Rng, mix: PersonalityMix): Personality {
  const w = MIX[mix]
  let total = 0
  for (const p of PERSONALITIES) total += w[p]
  let x = next(r) * total
  for (const p of PERSONALITIES) {
    x -= w[p]
    if (x < 0) return p
  }
  return 'domestique'
}

export const DEFAULT_USER_CDA = 0.32
export const DEFAULT_USER_WPRIME_J = 20_000

/** A physique value averaged over the balanced mix (the field the user is measured against) */
function balancedMean(of: (ph: Physique) => number): number {
  let total = 0
  let sum = 0
  for (const p of PERSONALITIES) {
    total += MIX.balanced[p]
    sum += MIX.balanced[p] * of(PHYSIQUE[p])
  }
  return sum / total
}

// No perks for the AI: personalities spread the refill and the CdA, but a balanced field
// averages the user's own (refill 1, the user's CdA)
export const MEAN_REFILL = balancedMean((ph) => ph.refill)
export const MEAN_CDA = balancedMean((ph) => ph.cda)
export const MEAN_DESCENT = balancedMean((ph) => ph.descent)

export function userProfile(u: UserSetup, id: number, team: number): RiderProfile {
  return {
    id, name: u.name ?? 'You', nickname: '', team, personality: 'opportunist', role: 'leader',
    ftpWkg: u.ftpW / u.weightKg, weightKg: u.weightKg, cda: u.cda ?? DEFAULT_USER_CDA,
    cp: u.ftpW, wPrimeJ: u.wPrimeJ ?? DEFAULT_USER_WPRIME_J, sprintW: u.sprintW ?? u.ftpW * 3.5,
    refill: 1, fatigue: 0.045, descent: 1, form: 0, age: u.young ? 23 : 30, isUser: true, rival: false,
  }
}

/** Reference W/kg when there is no user (balance runs of AI riders only) */
export const REFERENCE_FTP_WKG = 4

/** Build the field: riders 0..n-1, the user (when there is one) is rider 0 */
export function buildField(cfg: FieldConfig, seed: number): Field {
  const r = makeRng(seed * 7919 + 17)
  const spec = cfg.tier ? presetOf(cfg.tier).field : cfg.difficulty === 'custom' ? (cfg.custom ?? DIFFICULTY.amateur) : DIFFICULTY[cfg.difficulty]
  const mix = cfg.mix ?? 'balanced'
  const size = Math.max(2, Math.round(cfg.size))
  const nTeams = teamCount(size)
  const teamsBase = makeTeams(r, nTeams)
  if (cfg.user && cfg.playerTeam) {
    // Swap after the draw so the kit stays unique without changing the seeded riders.
    const { name, kit } = cfg.playerTeam
    const match = teamsBase.find(t => t.kit.primary === kit.primary)
    if (match) match.kit = teamsBase[0].kit
    teamsBase[0] = { id: 0, name, kit }
  }
  const riders: RiderProfile[] = []
  const userWkg = cfg.user ? cfg.user.ftpW / cfg.user.weightKg : REFERENCE_FTP_WKG
  const powerScale = userWkg / REFERENCE_FTP_WKG
  const userCda = cfg.user?.cda ?? DEFAULT_USER_CDA
  const usedNames = new Set<string>()

  if (cfg.user) riders.push(userProfile(cfg.user, 0, 0))
  const mates = cfg.user ? Math.max(0, Math.min(4, Math.round(cfg.teammates ?? 0))) : 0

  // Team slots: the user's team gets the team-mates, the rest share the AI riders evenly
  const aiCount = size - riders.length
  const teamOf: number[] = []
  for (let k = 0; k < mates; k++) teamOf.push(0)
  const others = cfg.user ? nTeams - 1 : nTeams
  const firstOther = cfg.user ? 1 : 0
  for (let k = teamOf.length; k < aiCount; k++) teamOf.push(firstOther + ((k - mates) % Math.max(1, others)))

  for (let k = 0; k < aiCount; k++) {
    const team = teamOf[k]
    const personality = team === 0 && cfg.user ? (k % 2 === 0 ? 'domestique' : 'rouleur') : personalityFor(r, mix)
    const ph = PHYSIQUE[personality]
    // Spread evenly over the difficulty band (with a little noise), so the field always has
    // riders stronger and weaker than the user
    const u = (k + 0.5 + (next(r) - 0.5) * 0.8) / aiCount
    const share = spec.minShare + (spec.maxShare - spec.minShare) * Math.min(1, Math.max(0, u))
    const ftpWkg = userWkg * share * ph.wkg
    // Match absolute watts on the flat as well as W/kg uphill, preserving
    // the weight differences between specialists.
    const weightKg = range(r, ph.kg[0], ph.kg[1]) + Math.max(-12, Math.min(12, ((cfg.user?.weightKg ?? 70) - 70) * 0.8))
    const ftpW = ftpWkg * weightKg
    let name = ''
    for (let tries = 0; tries < 20; tries++) {
      name = `${pick(r, FIRST)} ${pick(r, LAST)}`
      if (!usedNames.has(name)) break
    }
    usedNames.add(name)
    riders.push({
      id: riders.length, name, nickname: pick(r, NICK[personality]), team, personality, role: 'free',
      ftpWkg, weightKg, cda: ((userCda * ph.cda) / MEAN_CDA) * range(r, 0.96, 1.04),
      cp: ftpW * ph.cpShare, wPrimeJ: ph.wPrime * powerScale * spec.wPrimeScale * range(r, 0.85, 1.15),
      sprintW: ph.sprintWkg * weightKg * powerScale * share * range(r, 0.92, 1.08),
      refill: ph.refill / MEAN_REFILL, fatigue: ph.fatigue, descent: ph.descent / MEAN_DESCENT, form: Math.max(-0.07, Math.min(0.04, gauss(r) * 0.025)),
      age: Math.round(range(r, 20, 36)), isUser: false, rival: false,
    })
  }

  // Leaders: the strongest climber, puncheur or sprinter of each team; the rest work
  const teams: Team[] = teamsBase.map((t) => ({ ...t, leaderId: -1, isUser: !!cfg.user && t.id === 0 }))
  for (const t of teams) {
    const members = riders.filter((x) => x.team === t.id)
    if (members.length === 0) continue
    if (t.isUser) {
      t.leaderId = 0
      for (const m of members) if (!m.isUser) m.role = 'domestique'
      continue
    }
    const leaderScore = (x: RiderProfile) => x.ftpWkg * (x.personality === 'climber' || x.personality === 'puncheur' || x.personality === 'sprinter' ? 1.1 : 1)
    const leader = members.reduce((a, b) => (leaderScore(b) > leaderScore(a) ? b : a))
    leader.role = 'leader'
    t.leaderId = leader.id
    for (const m of members) if (m !== leader) m.role = m.personality === 'domestique' || m.personality === 'diesel' ? 'domestique' : 'free'
  }

  // The rival: the AI rider closest to the user's level (W/kg), not on the user's team
  if (cfg.user) {
    let best: RiderProfile | null = null
    for (const x of riders) {
      if (x.isUser || x.team === 0) continue
      if (!best || Math.abs(x.ftpWkg - userWkg) < Math.abs(best.ftpWkg - userWkg)) best = x
    }
    if (best) best.rival = true
  }
  // Applied after leader/rival selection so existing seeded field roles, names and FTPs stay unchanged
  for (const x of riders) {
    if (!x.isUser) x.descent = Math.max(0.9, Math.min(1.1, x.descent * range(r, 0.96, 1.04)))
  }
  return { riders, teams: teams.filter((t) => t.leaderId >= 0) }
}

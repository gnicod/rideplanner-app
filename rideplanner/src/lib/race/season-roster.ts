// Persistent seasonal UCR (Union Cycliste RidePlanner) peloton.
// Deterministic per season year: 12 teams × 6 riders = 72 recurring AI pros plus 4 user
// teammates. Every rider keeps the same name, nationality, team, kit, specialty and relative
// skill across every race of the season, scaled fairly around the user's FTP and weight.

import { presetOf, type RaceDifficulty } from './difficulty'
import {
  DEFAULT_USER_CDA,
  DIFFICULTY,
  MEAN_CDA,
  MEAN_DESCENT,
  MEAN_REFILL,
  MIX,
  NICK,
  PHYSIQUE,
  REFERENCE_FTP_WKG,
  TEAM_KITS,
  userProfile,
  type Field,
  type FieldConfig,
  type Personality,
  type PersonalityMix,
  type RiderProfile,
  type Role,
  type Team,
  type TeamKit,
} from './riders'
import { gauss, makeRng, next, pick, range, shuffle, type Rng } from './rng'

export const USER_ROSTER_ID = 'user'
export const USER_TEAM_ID = 'ucr-user-team'
const CANONICAL_ROSTER_YEAR = 2026

export function currentSeasonYear(): number {
  return new Date().getFullYear()
}

/** Map legacy year-stamped rosterIds (e.g. 'ucr-2026-01') to stable IDs ('ucr-01') */
export function normalizeRosterId(id: string): string {
  const mate = id.match(/^ucr-\d{4}-mate-(\d+)$/)
  if (mate) return `ucr-mate-${mate[1]}`
  const pro = id.match(/^ucr-\d{4}-(\d+)$/)
  if (pro) return `ucr-${pro[1]}`
  return id
}

export type FormState = 'peaking' | 'good' | 'steady' | 'offPeak'

export interface RiderSeasonalForm {
  /** Normalized seasonal form score in [-1, 1] */
  score: number
  /** Power multiplier delta for race physics (roughly -0.018..+0.020) */
  powerDelta: number
  state: FormState
  /** Primary peak month (0..11) */
  peakMonth: number
}

export type NationalityCode = 'FR' | 'IT' | 'ES' | 'BE' | 'NL' | 'DK' | 'DE' | 'CH' | 'GB' | 'CO' | 'NO'

export interface NationalityInfo {
  code: NationalityCode
  uci: string
  flag: string
}

export const NATIONALITIES: Record<NationalityCode, NationalityInfo> = {
  FR: { code: 'FR', uci: 'FRA', flag: '🇫🇷' },
  IT: { code: 'IT', uci: 'ITA', flag: '🇮🇹' },
  ES: { code: 'ES', uci: 'ESP', flag: '🇪🇸' },
  BE: { code: 'BE', uci: 'BEL', flag: '🇧🇪' },
  NL: { code: 'NL', uci: 'NED', flag: '🇳🇱' },
  DK: { code: 'DK', uci: 'DEN', flag: '🇩🇰' },
  DE: { code: 'DE', uci: 'GER', flag: '🇩🇪' },
  CH: { code: 'CH', uci: 'SUI', flag: '🇨🇭' },
  GB: { code: 'GB', uci: 'GBR', flag: '🇬🇧' },
  CO: { code: 'CO', uci: 'COL', flag: '🇨🇴' },
  NO: { code: 'NO', uci: 'NOR', flag: '🇳🇴' },
}

export function nationalityInfo(code: string | undefined): NationalityInfo {
  if (code && code in NATIONALITIES) return NATIONALITIES[code as NationalityCode]
  return { code: 'FR', uci: (code ?? '—').toUpperCase().slice(0, 3), flag: '🏳️' }
}

const NAME_POOLS: Record<NationalityCode, { first: readonly string[]; last: readonly string[] }> = {
  FR: {
    first: ['Lucas', 'Hugo', 'Mathis', 'Bastien', 'Rémi', 'Julien', 'Thibaut', 'Loïc', 'Maxime', 'Antoine', 'Quentin', 'Florian', 'Kévin', 'Valentin', 'Gaëtan', 'Yannick', 'Romain', 'Clément', 'Benoît', 'Adrien'],
    last: ['Marchand', 'Lefèvre', 'Garnier', 'Rousseau', 'Faure', 'Chevalier', 'Perrin', 'Boyer', 'Gauthier', 'Morel', 'Leclerc', 'Roche', 'Aubert', 'Vidal', 'Lemaire', 'Barbier', 'Picard', 'Renaud', 'Arnaud', 'Collet', 'Mercier', 'Tissot'],
  },
  IT: {
    first: ['Matteo', 'Lorenzo', 'Davide', 'Pietro', 'Enzo', 'Filippo', 'Simone', 'Giacomo', 'Andrea', 'Marco', 'Alberto', 'Nicola', 'Federico', 'Edoardo'],
    last: ['Ferraro', 'Colombo', 'Rinaldi', 'Galli', 'Bellini', 'Moretti', 'Conti', 'Ricci', 'Marchetti', 'Lombardi', 'Fontana', 'Serra', 'Caruso', 'Barbieri'],
  },
  ES: {
    first: ['Pablo', 'Iker', 'Mikel', 'Unai', 'Javier', 'Diego', 'Carlos', 'Álex', 'Rubén', 'Sergio', 'Iván', 'Gorka', 'Peio', 'Raúl'],
    last: ['Etxeberria', 'Arregi', 'Olano', 'Iriarte', 'Zubiri', 'Castaño', 'Serrano', 'Navarro', 'Delgado', 'Ortega', 'Molina', 'Herrera', 'Vargas', 'Salazar'],
  },
  BE: {
    first: ['Wout', 'Arne', 'Stijn', 'Jens', 'Jasper', 'Bram', 'Tim', 'Pieter', 'Dries', 'Sander', 'Yves', 'Lander'],
    last: ['Van Daele', 'De Smet', 'Peeters', 'Claes', 'Willems', 'Maes', 'Jacobs', 'Mertens', 'Vermeer', 'De Vries', 'Hendriks', 'Hermans'],
  },
  NL: {
    first: ['Mathieu', 'Daan', 'Luuk', 'Bram', 'Lars', 'Koen', 'Jeroen', 'Niels', 'Thijs', 'Sven'],
    last: ['Jansen', 'Visser', 'Bakker', 'De Jong', 'Van Dijk', 'Mulder', 'Bos', 'Koster', 'Smit', 'Meijer'],
  },
  DK: {
    first: ['Jonas', 'Mads', 'Kasper', 'Mikkel', 'Anders', 'Emil', 'Søren', 'Niklas'],
    last: ['Holm', 'Lund', 'Nielsen', 'Møller', 'Krogh', 'Dahl', 'Vestergaard', 'Bjerre'],
  },
  DE: {
    first: ['Felix', 'Tobias', 'Nils', 'Lukas', 'Max', 'Florian', 'Stefan', 'Jan'],
    last: ['Brandt', 'Keller', 'Weber', 'Richter', 'Schulz', 'Vogel', 'Hartmann', 'Bauer'],
  },
  CH: {
    first: ['Marc', 'Silvan', 'Reto', 'Fabian', 'Stefan', 'Yann', 'Cyril', 'Mauro'],
    last: ['Küng', 'Hirschi', 'Schmid', 'Keller', 'Bürgi', 'Moser', 'Graf', 'Weber'],
  },
  GB: {
    first: ['Tom', 'Owen', 'Callum', 'Ben', 'Harry', 'Jake', 'Sam', 'Oliver'],
    last: ['Hughes', 'Price', 'Davies', 'Wright', 'Walker', 'Turner', 'Ward', 'Foster'],
  },
  CO: {
    first: ['Nairo', 'Andrés', 'Mateo', 'Joaquín', 'Sergio', 'Daniel', 'Esteban', 'Santiago'],
    last: ['Quintero', 'Ospina', 'Cárdenas', 'Duarte', 'Giraldo', 'Restrepo', 'Mendoza', 'Pacheco'],
  },
  NO: {
    first: ['Oskar', 'Sindre', 'Henrik', 'Vegard', 'Anders', 'Tobias'],
    last: ['Solberg', 'Bakken', 'Hauge', 'Dahl', 'Nygård', 'Berg'],
  },
}

const OTHER_NATIONALITIES: readonly NationalityCode[] = ['FR', 'IT', 'ES', 'BE', 'NL', 'DK', 'DE', 'CH', 'GB', 'CO', 'NO']

export interface SeasonTeamDef {
  id: string
  index: number
  name: string
  code: string
  nationality: NationalityCode
  kit: TeamKit
}

export const SEASON_TEAM_DEFS: readonly SeasonTeamDef[] = [
  { id: 'ucr-team-01', index: 0, name: 'Vélo Jura', code: 'JUR', nationality: 'FR', kit: TEAM_KITS[0] },
  { id: 'ucr-team-02', index: 1, name: 'Team Dolomiti', code: 'DOL', nationality: 'IT', kit: TEAM_KITS[1] },
  { id: 'ucr-team-03', index: 2, name: 'Equipo Cantabria', code: 'CAN', nationality: 'ES', kit: TEAM_KITS[2] },
  { id: 'ucr-team-04', index: 3, name: 'Racing Flandria', code: 'FLA', nationality: 'BE', kit: TEAM_KITS[3] },
  { id: 'ucr-team-05', index: 4, name: 'Squadra Piemonte', code: 'PIE', nationality: 'IT', kit: TEAM_KITS[4] },
  { id: 'ucr-team-06', index: 5, name: 'Groupe Ardenne', code: 'ARD', nationality: 'BE', kit: TEAM_KITS[5] },
  { id: 'ucr-team-07', index: 6, name: 'Union Vosges', code: 'VOS', nationality: 'FR', kit: TEAM_KITS[6] },
  { id: 'ucr-team-08', index: 7, name: 'Ciclo Navarra', code: 'NAV', nationality: 'ES', kit: TEAM_KITS[7] },
  { id: 'ucr-team-09', index: 8, name: 'Team Brabant', code: 'BRA', nationality: 'NL', kit: TEAM_KITS[8] },
  { id: 'ucr-team-10', index: 9, name: 'Equipo Asturias', code: 'AST', nationality: 'ES', kit: TEAM_KITS[9] },
  { id: 'ucr-team-11', index: 10, name: 'Vélo Cévennes', code: 'CEV', nationality: 'FR', kit: TEAM_KITS[10] },
  { id: 'ucr-team-12', index: 11, name: 'Squadra Toscana', code: 'TOS', nationality: 'IT', kit: TEAM_KITS[11] },
]

export interface RiderRatings {
  climb: number
  sprint: number
  punch: number
  flat: number
  endurance: number
  descent: number
  overall: number
}

export interface SeasonRider {
  rosterId: string
  name: string
  nickname: string
  nationality: NationalityCode
  age: number
  teamId: string
  teamName: string
  teamCode: string
  kit: TeamKit
  personality: Personality
  role: Role
  /** Persistent relative strength in [0, 1] mapped onto the race's difficulty band */
  skill: number
  /** Deterministic personal variation multipliers (around 1.0) */
  weightRel: number
  cdaMult: number
  wPrimeMult: number
  sprintMult: number
  descentMult: number
  /** Day of year (0..364) for primary seasonal peak */
  peakDay: number
  /** Day of year (0..364) for secondary seasonal peak */
  secondaryPeakDay: number
  /** Gaussian width (days) of seasonal form peaks */
  peakWidth: number
  ratings: RiderRatings
  isUserMate: boolean
}

export interface SeasonTeam extends SeasonTeamDef {
  riderIds: string[]
  leaderId: string
}

export interface SeasonRoster {
  year: number
  teams: SeasonTeam[]
  riders: SeasonRider[]
  userMates: SeasonRider[]
  byId: Map<string, SeasonRider>
}

const LEADER_PERSONALITIES: readonly Personality[] = ['climber', 'sprinter', 'puncheur', 'rouleur']
const SPECIALIST_POOL: readonly Personality[] = ['climber', 'sprinter', 'rouleur', 'puncheur', 'baroudeur', 'opportunist']
const SUPPORT_POOL: readonly Personality[] = ['domestique', 'diesel']

const clampRating = (v: number) => Math.max(50, Math.min(99, Math.round(v)))

function computeRatings(personality: Personality, skill: number, descentMult: number, wPrimeMult: number, sprintMult: number): RiderRatings {
  const ph = PHYSIQUE[personality]
  const base = 58 + skill * 29
  // Specialty offsets keep scouting ratings faithful to real physics
  const climbOff = personality === 'climber' ? 12 : personality === 'puncheur' ? 6 : personality === 'sprinter' ? -12 : personality === 'rouleur' ? -4 : personality === 'baroudeur' ? 1 : personality === 'opportunist' ? 2 : personality === 'diesel' ? 0 : -2
  const sprintOff = (ph.sprintWkg - 15.5) * 2.1 + (sprintMult - 1) * 20
  const punchOff = (ph.wPrime - 18_500) / 800 + (personality === 'puncheur' ? 8 : personality === 'opportunist' ? 4 : personality === 'diesel' ? -5 : 0) + (wPrimeMult - 1) * 18
  const flatOff = (0.315 - ph.cda) * 260 + (personality === 'rouleur' ? 9 : personality === 'diesel' ? 7 : personality === 'sprinter' ? 4 : personality === 'climber' ? -7 : 0)
  const enduranceOff = (0.045 - ph.fatigue) * 420 + (ph.refill - 1.05) * 20 + (personality === 'baroudeur' ? 5 : personality === 'diesel' ? 8 : 0)
  const descentOff = (ph.descent - 1) * 240 + (descentMult - 1) * 60

  const climb = clampRating(base + climbOff)
  const sprint = clampRating(base + sprintOff)
  const punch = clampRating(base + punchOff)
  const flat = clampRating(base + flatOff)
  const endurance = clampRating(base + enduranceOff)
  const descent = clampRating(base + descentOff)
  const topTwo = [climb, sprint, punch, flat, endurance, descent].sort((a, b) => b - a)
  const overall = clampRating(topTwo[0] * 0.35 + topTwo[1] * 0.25 + (climb + sprint + punch + flat + endurance + descent) / 6 * 0.4)
  return { climb, sprint, punch, flat, endurance, descent, overall }
}

function uniqueName(r: Rng, nat: NationalityCode, used: Set<string>): { name: string; nat: NationalityCode } {
  const tryNat = (code: NationalityCode): string | null => {
    const pool = NAME_POOLS[code]
    for (let i = 0; i < 30; i++) {
      const candidate = `${pick(r, pool.first)} ${pick(r, pool.last)}`
      if (!used.has(candidate)) return candidate
    }
    return null
  }
  const primary = tryNat(nat)
  if (primary) {
    used.add(primary)
    return { name: primary, nat }
  }
  for (const fallback of shuffle(r, OTHER_NATIONALITIES.slice())) {
    const alt = tryNat(fallback)
    if (alt) {
      used.add(alt)
      return { name: alt, nat: fallback }
    }
  }
  const last = `Rider ${used.size + 1}`
  used.add(last)
  return { name: last, nat }
}

function pickNationality(r: Rng, home: NationalityCode): NationalityCode {
  if (next(r) < 0.55) return home
  return pick(r, OTHER_NATIONALITIES)
}

function circularDayDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 365
  return Math.min(diff, 365 - diff)
}

function dayOfYearUtc(dateMs: number): number {
  const d = new Date(dateMs)
  const start = Date.UTC(d.getUTCFullYear(), 0, 1)
  return Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - start) / 86_400_000)
}

function rawFormScore(peakDay: number, secondaryPeakDay: number, peakWidth: number, day: number): number {
  const d1 = circularDayDistance(day, peakDay)
  const d2 = circularDayDistance(day, secondaryPeakDay)
  const w1 = Math.exp(-(d1 * d1) / (2 * peakWidth * peakWidth))
  const w2 = 0.55 * Math.exp(-(d2 * d2) / (2 * (peakWidth * 0.9) * (peakWidth * 0.9)))
  // Centered around ~0 so off-peak riders dip below 0 and peaking riders shine
  const combined = Math.max(w1, w2)
  return Math.max(-1, Math.min(1, (combined - 0.42) * 1.72))
}

function pickPeakDays(r: Rng, personality: Personality): { peakDay: number; secondaryPeakDay: number; peakWidth: number } {
  // Climbers & diesels peak toward Grand Tour summer; puncheurs/rouleurs/sprinters skew spring/autumn
  const summer = personality === 'climber' || personality === 'diesel'
  const spring = personality === 'rouleur' || personality === 'puncheur'
  const peakDay = summer
    ? Math.round(range(r, 155, 225))
    : spring
      ? Math.round(range(r, 70, 130))
      : Math.round(range(r, 55, 245))
  const secondaryPeakDay = (peakDay + Math.round(range(r, 115, 175))) % 365
  const peakWidth = Math.round(range(r, 32, 48))
  return { peakDay, secondaryPeakDay, peakWidth }
}

/** Deterministic seasonal form wave for a rider on a given date */
export function riderSeasonalForm(rider: Pick<SeasonRider, 'peakDay' | 'secondaryPeakDay' | 'peakWidth'>, dateMs: number): RiderSeasonalForm {
  const day = dayOfYearUtc(dateMs)
  const score = rawFormScore(rider.peakDay, rider.secondaryPeakDay, rider.peakWidth, day)
  const powerDelta = score * 0.019
  const state: FormState = score >= 0.55 ? 'peaking' : score >= 0.15 ? 'good' : score >= -0.35 ? 'steady' : 'offPeak'
  const peakMonth = Math.min(11, Math.floor((rider.peakDay / 365) * 12))
  return { score, powerDelta, state, peakMonth }
}

/** 12 monthly form scores (-1..+1, Jan..Dec) for the rider fiche form arc */
export function riderFormCurve(rider: Pick<SeasonRider, 'peakDay' | 'secondaryPeakDay' | 'peakWidth'>): number[] {
  return Array.from({ length: 12 }, (_, m) => {
    const midDay = Math.round((m + 0.5) * (365 / 12))
    return Math.round(rawFormScore(rider.peakDay, rider.secondaryPeakDay, rider.peakWidth, midDay) * 100) / 100
  })
}

function buildRosterForYear(year: number): SeasonRoster {
  // Always seed from CANONICAL_ROSTER_YEAR so the same 72 riders keep their UCR history across year boundaries
  const r = makeRng(CANONICAL_ROSTER_YEAR * 104729 + 13)
  const ageShift = year - CANONICAL_ROSTER_YEAR
  const usedNames = new Set<string>()
  const teams: SeasonTeam[] = []
  const riders: SeasonRider[] = []
  const byId = new Map<string, SeasonRider>()

  let seq = 1
  for (let ti = 0; ti < SEASON_TEAM_DEFS.length; ti++) {
    const def = SEASON_TEAM_DEFS[ti]
    // Guarantee diverse team leaders across all 12 teams (3 climbers, 3 sprinters, 3 puncheurs, 3 rouleurs)
    const leaderPers = LEADER_PERSONALITIES[ti % LEADER_PERSONALITIES.length]
    const specPool = shuffle(r, SPECIALIST_POOL.filter((p) => p !== leaderPers))
    const squadPersonalities: Personality[] = [
      leaderPers,
      specPool[0],
      specPool[1],
      specPool[2],
      SUPPORT_POOL[0],
      SUPPORT_POOL[1],
    ]
    const teamRiderIds: string[] = []

    for (let si = 0; si < squadPersonalities.length; si++) {
      const personality = squadPersonalities[si]
      const ph = PHYSIQUE[personality]
      const rosterId = `ucr-${String(seq++).padStart(2, '0')}`
      const isLeader = si === 0
      const isSupport = si >= 4
      const role: Role = isLeader ? 'leader' : isSupport ? 'domestique' : 'free'

      // Leaders span 0.78–0.99, specialists 0.42–0.77, domestiques/diesels 0.08–0.44
      const skill = isLeader
        ? range(r, 0.78, 0.99)
        : isSupport
          ? range(r, 0.08, 0.44)
          : range(r, 0.42, 0.77)

      const { name, nat } = uniqueName(r, pickNationality(r, def.nationality), usedNames)
      // Roughly 25% of the peloton aged 20–25 for the white jersey battle
      const baseAge = next(r) < 0.28 ? Math.round(range(r, 20, 25)) : Math.round(range(r, 26, 36))
      const age = Math.max(19, Math.min(38, baseAge + ageShift))
      const weightRel = range(r, ph.kg[0], ph.kg[1])
      const cdaMult = range(r, 0.96, 1.04)
      const wPrimeMult = range(r, 0.85, 1.15)
      const sprintMult = range(r, 0.92, 1.08)
      const descentMult = range(r, 0.96, 1.04)
      const { peakDay, secondaryPeakDay, peakWidth } = pickPeakDays(r, personality)

      const rider: SeasonRider = {
        rosterId,
        name,
        nickname: pick(r, NICK[personality]),
        nationality: nat,
        age,
        teamId: def.id,
        teamName: def.name,
        teamCode: def.code,
        kit: def.kit,
        personality,
        role,
        skill,
        weightRel,
        cdaMult,
        wPrimeMult,
        sprintMult,
        descentMult,
        peakDay,
        secondaryPeakDay,
        peakWidth,
        ratings: computeRatings(personality, skill, descentMult, wPrimeMult, sprintMult),
        isUserMate: false,
      }
      riders.push(rider)
      byId.set(rosterId, rider)
      teamRiderIds.push(rosterId)
    }

    teams.push({
      ...def,
      riderIds: teamRiderIds,
      leaderId: teamRiderIds[0],
    })
  }

  // 4 persistent teammates for the user's squad
  const userMates: SeasonRider[] = []
  for (let m = 0; m < 4; m++) {
    const personality: Personality = m % 2 === 0 ? 'domestique' : 'rouleur'
    const ph = PHYSIQUE[personality]
    const rosterId = `ucr-mate-${m + 1}`
    const { name, nat } = uniqueName(r, 'FR', usedNames)
    const skill = range(r, 0.42, 0.62)
    const baseAge = m === 0 ? Math.round(range(r, 22, 25)) : Math.round(range(r, 25, 33))
    const age = Math.max(19, Math.min(38, baseAge + ageShift))
    const weightRel = range(r, ph.kg[0], ph.kg[1])
    const cdaMult = range(r, 0.97, 1.03)
    const wPrimeMult = range(r, 0.9, 1.1)
    const sprintMult = range(r, 0.95, 1.05)
    const descentMult = range(r, 0.97, 1.03)
    const { peakDay, secondaryPeakDay, peakWidth } = pickPeakDays(r, personality)

    const mate: SeasonRider = {
      rosterId,
      name,
      nickname: pick(r, NICK[personality]),
      nationality: nat,
      age,
      teamId: USER_TEAM_ID,
      teamName: 'Your team',
      teamCode: 'YOU',
      kit: TEAM_KITS[0],
      personality,
      role: 'domestique',
      skill,
      weightRel,
      cdaMult,
      wPrimeMult,
      sprintMult,
      descentMult,
      peakDay,
      secondaryPeakDay,
      peakWidth,
      ratings: computeRatings(personality, skill, descentMult, wPrimeMult, sprintMult),
      isUserMate: true,
    }
    userMates.push(mate)
    byId.set(rosterId, mate)
  }

  return { year, teams, riders, userMates, byId }
}

const rosterCache = new Map<number, SeasonRoster>()

export function seasonRoster(year = currentSeasonYear()): SeasonRoster {
  const cached = rosterCache.get(year)
  if (cached) return cached
  const built = buildRosterForYear(year)
  rosterCache.set(year, built)
  return built
}

export function seasonRiderById(rosterId: string, year = currentSeasonYear()): SeasonRider | undefined {
  return seasonRoster(year).byId.get(normalizeRosterId(rosterId))
}

function teamAffinity(roster: SeasonRoster, team: SeasonTeam, mix: PersonalityMix): number {
  const weights = MIX[mix]
  let sum = 0
  for (const id of team.riderIds) {
    const rider = roster.byId.get(id)
    if (rider) sum += weights[rider.personality]
  }
  return sum / Math.max(1, team.riderIds.length)
}

function pickWeighted<T>(r: Rng, items: readonly T[], weightOf: (item: T) => number): T {
  let total = 0
  for (const item of items) total += Math.max(0.05, weightOf(item))
  let x = next(r) * total
  for (const item of items) {
    x -= Math.max(0.05, weightOf(item))
    if (x < 0) return item
  }
  return items[items.length - 1]
}

function instantiateRider(
  sr: SeasonRider,
  id: number,
  teamIndex: number,
  cfg: FieldConfig,
  spec: { minShare: number; maxShare: number; wPrimeScale: number },
  r: Rng,
  evalDateMs: number,
): RiderProfile {
  const ph = PHYSIQUE[sr.personality]
  const userWkg = cfg.user ? cfg.user.ftpW / cfg.user.weightKg : REFERENCE_FTP_WKG
  const powerScale = userWkg / REFERENCE_FTP_WKG
  const userCda = cfg.user?.cda ?? DEFAULT_USER_CDA
  const share = spec.minShare + (spec.maxShare - spec.minShare) * Math.min(1, Math.max(0, sr.skill))
  const ftpWkg = userWkg * share * ph.wkg
  const weightKg = sr.weightRel + Math.max(-12, Math.min(12, ((cfg.user?.weightKg ?? 70) - 70) * 0.8))
  const ftpW = ftpWkg * weightKg
  const seasonal = riderSeasonalForm(sr, evalDateMs)
  const form = Math.max(-0.07, Math.min(0.05, gauss(r) * 0.025 + seasonal.powerDelta))
  return {
    id,
    name: sr.name,
    nickname: sr.nickname,
    team: teamIndex,
    personality: sr.personality,
    role: sr.role,
    ftpWkg,
    weightKg,
    cda: ((userCda * ph.cda) / MEAN_CDA) * sr.cdaMult,
    cp: ftpW * ph.cpShare,
    wPrimeJ: ph.wPrime * powerScale * spec.wPrimeScale * sr.wPrimeMult,
    sprintW: ph.sprintWkg * weightKg * powerScale * share * sr.sprintMult,
    refill: ph.refill / MEAN_REFILL,
    fatigue: ph.fatigue,
    descent: Math.max(0.9, Math.min(1.1, (ph.descent / MEAN_DESCENT) * sr.descentMult)),
    form,
    age: sr.age,
    isUser: false,
    rival: false,
    rosterId: sr.rosterId,
    nationality: sr.nationality,
    teamCode: sr.teamCode,
  }
}

/** Build a race field drawn from the persistent seasonal UCR peloton */
export function buildSeasonField(cfg: FieldConfig, seed: number, seasonYear = cfg.seasonYear ?? currentSeasonYear()): Field {
  const roster = seasonRoster(seasonYear)
  const evalDateMs = cfg.raceDateMs ?? Date.UTC(seasonYear, 5, 15)
  const r = makeRng(seed * 7919 + 17)
  const spec = cfg.tier
    ? presetOf(cfg.tier as RaceDifficulty).field
    : cfg.difficulty === 'custom'
      ? (cfg.custom ?? DIFFICULTY.amateur)
      : DIFFICULTY[cfg.difficulty]
  const mix = cfg.mix ?? 'balanced'
  const size = Math.max(2, Math.round(cfg.size))
  const userWkg = cfg.user ? cfg.user.ftpW / cfg.user.weightKg : REFERENCE_FTP_WKG

  const riders: RiderProfile[] = []
  const teams: Team[] = []

  if (cfg.user) {
    const u = userProfile(cfg.user, 0, 0)
    u.rosterId = USER_ROSTER_ID
    u.nationality = cfg.nationality
    u.teamCode = 'YOU'
    riders.push(u)
    teams.push({
      id: 0,
      name: cfg.playerTeam?.name ?? (cfg.user.name ? `${cfg.user.name} Racing` : 'Your team'),
      kit: cfg.playerTeam?.kit ?? TEAM_KITS[0],
      leaderId: 0,
      isUser: true,
    })
  }

  if (cfg.worldField && cfg.user) {
    const { country, discipline, defender } = cfg.worldField
    if (cfg.worldField.domestic) {
      // Club teams stay together at Nationals. No foreign substitutes.
      riders[0].nationality = country
      const clubs = new Map<string, Team>()
      for (const sr of roster.riders) {
        if (sr.nationality !== country) continue
        let team = clubs.get(sr.teamId)
        if (!team) {
          team = { id: teams.length, name: sr.teamName, kit: sr.kit, leaderId: riders.length, isUser: false }
          clubs.set(sr.teamId, team)
          teams.push(team)
        }
        const rider = instantiateRider(sr, riders.length, team.id, cfg, spec, r, evalDateMs)
        rider.role = rider.id === team.leaderId ? 'leader' : 'free'
        riders.push(rider)
      }
      return { riders, teams }
    }
    const colours: Record<NationalityCode, string> = {
      FR: '#2448ad', IT: '#0098db', ES: '#db2128', BE: '#78cdf0', NL: '#ff6900',
      DK: '#af142e', DE: '#27282c', CH: '#fa3436', GB: '#192652', CO: '#ffcd00', NO: '#a30a49',
    }
    const score = (p: SeasonRider) => discipline === 'itt'
      ? p.ratings.flat * .6 + p.ratings.endurance * .4 : p.ratings.overall
    const candidates = roster.riders.slice().sort((a,b) =>
      Number(b.rosterId === defender) - Number(a.rosterId === defender) || score(b) - score(a))
    const nations = new Map<NationalityCode, Team>()
    teams.length = 0
    function nationalTeam(code: NationalityCode, leaderId: number) {
      let team = nations.get(code)
      if (!team) {
        const { flag, uci } = NATIONALITIES[code]
        team = { id: teams.length, name: flag + ' ' + uci, leaderId, isUser: code === country,
          kit: { primary: colours[code], secondary: '#ffffff' } }
        nations.set(code, team)
        teams.push(team)
      }
      return team
    }
    nationalTeam(country, 0)
    riders[0].nationality = country
    riders[0].teamCode = NATIONALITIES[country].uci
    for (const sr of candidates.slice(0, size - 1)) {
      const team = nationalTeam(sr.nationality, riders.length)
      const p = instantiateRider(sr, riders.length, team.id, cfg, spec, r, evalDateMs)
      p.teamCode = NATIONALITIES[sr.nationality].uci
      p.role = p.id === team.leaderId ? 'leader' : team.isUser ? 'domestique' : 'free'
      riders.push(p)
    }
    return { riders, teams }
  }

  const mates = cfg.user ? Math.max(0, Math.min(4, Math.round(cfg.teammates ?? 0))) : 0
  for (let m = 0; m < mates && riders.length < size; m++) {
    const sr = roster.userMates[(m + (cfg.teammateOffset ?? 0)) % roster.userMates.length]
    const profile = instantiateRider(sr, riders.length, 0, cfg, spec, r, evalDateMs)
    profile.role = 'domestique'
    riders.push(profile)
  }

  const otherCount = Math.max(0, size - riders.length)
  if (otherCount > 0) {
    const previous = new Set(cfg.previousOpponents?.map(normalizeRosterId))
    const availableTeams = roster.teams.slice()
    const allTeams = cfg.fullTeamField && otherCount >= availableTeams.length
    const opposingTeamCount = allTeams ? availableTeams.length
      : Math.min(availableTeams.length, Math.max(3, Math.ceil(otherCount / 4)))
    const invited: SeasonTeam[] = []
    const pool = availableTeams.slice()
    const freshSlots: number[] = []
    let capacity = 0
    // Include extra teams when needed to use all available fresh riders in a large field.
    while (pool.length && (invited.length < opposingTeamCount || capacity < otherCount)) {
      const fresh = pool.filter(t => t.riderIds.every(id => !previous.has(id)))
      const chosen = pickWeighted(r, fresh.length ? fresh : pool, (t) => Math.pow(teamAffinity(roster, t, mix), 1.4))
      invited.push(chosen)
      pool.splice(pool.indexOf(chosen), 1)
      const count = chosen.riderIds.filter(id => !previous.has(id)).length
      freshSlots.push(count)
      capacity += count
    }

    // Fill each team evenly, allowing repeats only once all fresh riders are assigned.
    // A team still fields a rider when everyone on its roster raced
    // last time. Rotate the helpers before repeating any more starters.
    const slots = invited.map(() => allTeams ? 1 : 0)
    if (allTeams) capacity += freshSlots.filter(count => count === 0).length
    for (let i = allTeams ? invited.length : 0; i < otherCount; i++) {
      let best = -1
      for (let j = 0; j < invited.length; j++) {
        const limit = i < capacity ? freshSlots[j] : invited[j].riderIds.length
        if (slots[j] < limit && (best < 0 || slots[j] < slots[best])) best = j
      }
      if (best < 0) break
      slots[best]++
    }

    for (let ti = 0; ti < invited.length; ti++) {
      const teamDef = invited[ti]
      const count = slots[ti]
      if (count <= 0) continue
      const teamIndex = teams.length
      const teamMembers: RiderProfile[] = []
      const squad = teamDef.riderIds.map((id) => roster.byId.get(id)!).filter(Boolean)
      const selected: SeasonRider[] = []

      const fresh = squad.filter(s => !previous.has(s.rosterId))
      const leader = (fresh.length ? fresh : squad).find(s => s.rosterId === teamDef.leaderId)
      if (leader) selected.push(leader)

      const rest = squad.filter(s => s !== leader)
      const weights = MIX[mix]
      while (selected.length < count && rest.length > 0) {
        const unused = rest.filter(s => !previous.has(s.rosterId))
        const picked = pickWeighted(r, unused.length ? unused : rest, (s) => {
          const f = riderSeasonalForm(s, evalDateMs)
          return weights[s.personality] * (0.7 + s.skill * 0.5) * (1 + f.score * 0.2)
        })
        selected.push(picked)
        const idx = rest.indexOf(picked)
        if (idx >= 0) rest.splice(idx, 1)
      }

      for (const sr of selected) {
        const profile = instantiateRider(sr, riders.length, teamIndex, cfg, spec, r, evalDateMs)
        riders.push(profile)
        teamMembers.push(profile)
      }

      const teamLeader = teamMembers.find((m) => m.rosterId === teamDef.leaderId) ?? teamMembers[0]
      for (const m of teamMembers) {
        if (m.id === teamLeader.id) m.role = 'leader'
        else m.role = m.personality === 'domestique' || m.personality === 'diesel' ? 'domestique' : 'free'
      }

      teams.push({
        id: teamIndex,
        name: teamDef.name,
        kit: teamDef.kit,
        leaderId: teamLeader.id,
        isUser: false,
      })
    }
  }

  // Pick the closest opposing AI rider as the user's rival for the race
  if (cfg.user) {
    let best: RiderProfile | null = null
    for (const x of riders) {
      if (x.isUser || x.team === 0) continue
      if (!best || Math.abs(x.ftpWkg - userWkg) < Math.abs(best.ftpWkg - userWkg)) best = x
    }
    if (best) best.rival = true
  }

  return { riders, teams }
}

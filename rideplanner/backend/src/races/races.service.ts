import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { Race, RaceStage } from './entities/race.entity'
import { CreateRaceDto, difficultyOf, StageResultDto, type RaceDifficulty } from './dto/race.dto'
import { UsersService } from '../users/users.service'
import { METRICS } from '../metrics/metrics'
import {
  applyStageResults,
  isRiderNumberMap,
  stateProblem,
  standings,
  summarize,
  type RaceSummary,
  type StageRaceState,
  type StageResults,
  type Standings,
} from './race-state'

type Auth0User = { auth0Id: string; email?: string; name?: string }

/** A stored state stays small: a 60-rider field is ~20 KB */
export const MAX_STATE_BYTES = 256_000
const LIST_LIMIT = 50

/** GET /v1/races: one line per race, no profiles and no field */
export interface RaceListItem {
  id: string
  clientId: string
  name: string
  kind: string
  status: string
  difficulty: RaceDifficulty
  stages: Array<Omit<RaceStage, 'profile'>>
  summary: RaceSummary
  createdAt: Date
  updatedAt: Date
}

/** GET /v1/races/:id and the writes: the whole race, its summary and the standings */
export type RaceView = Race & { difficulty: RaceDifficulty; summary: RaceSummary; standings: Standings }

const isPair = (p: unknown): p is [number, number] =>
  Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === 'number' && Number.isFinite(v))

/** Races against AI riders (ride-app-plan.md A2). Owner only: another rider's race is a 404, never a 403 */
@Injectable()
export class RacesService {
  constructor(
    @InjectRepository(Race)
    private readonly repo: Repository<Race>,
    private readonly usersService: UsersService,
  ) {}

  private async resolveUserId(auth0User: Auth0User): Promise<string> {
    const user = await this.usersService.createOrUpdateFromAuth0({
      auth0Id: auth0User.auth0Id,
      email: auth0User.email || auth0User.auth0Id,
      name: auth0User.name || auth0User.email || auth0User.auth0Id,
    })
    return user.id
  }

  private view(race: Race): RaceView {
    return {
      ...race,
      difficulty: difficultyOf(race.config.difficulty),
      summary: summarize(race.state),
      standings: standings(race.state),
    }
  }

  async create(auth0User: Auth0User, dto: CreateRaceDto): Promise<RaceView> {
    const userId = await this.resolveUserId(auth0User)
    const existing = await this.repo.findOne({ where: { userId, clientId: dto.clientId } })
    if (existing) return this.view(existing)
    const n = dto.stages.length
    if (dto.kind === 'one-day' && n !== 1) throw new BadRequestException('a one-day race has exactly one stage')
    if (dto.kind === 'stage' && n < 2) throw new BadRequestException('a stage race has 2 to 21 stages')
    if (!dto.stages.every((s) => s.profile.every(isPair))) {
      throw new BadRequestException('a stage profile is a list of [distance, elevation] pairs')
    }
    // The difficulty rides in the config; absent, or not one of the four (an older client): Normal
    const difficulty = dto.difficulty ?? difficultyOf(dto.config.difficulty)
    const problem = stateProblem(dto.state, n)
    if (problem) throw new BadRequestException(problem)
    if (JSON.stringify(dto.state).length > MAX_STATE_BYTES) throw new BadRequestException('state is too large')
    const race = this.repo.create({
      userId,
      clientId: dto.clientId,
      name: dto.name,
      kind: dto.kind,
      status: 'active',
      config: { ...dto.config, difficulty },
      stages: dto.stages.map((s) => ({
        routeId: s.routeId,
        name: s.name,
        distanceM: s.distanceM,
        ...(s.gainM !== undefined ? { gainM: s.gainM } : {}),
        ...(s.format === 'itt' ? { format: 'itt' as const } : {}),
        profile: s.profile,
      })),
      state: dto.state as unknown as StageRaceState,
      results: [],
    })
    const saved = await this.repo.save(race)
    METRICS.racesSaved.inc({ format: dto.kind })
    return this.view(saved)
  }

  /** My races, the latest touched first, with the summary line (next stage, GC place, jerseys) */
  async list(auth0User: Auth0User): Promise<RaceListItem[]> {
    const userId = await this.resolveUserId(auth0User)
    const races = await this.repo.find({ where: { userId }, order: { updatedAt: 'DESC' }, take: LIST_LIMIT })
    return races
      .sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt))
      .map((r) => ({
        id: r.id,
        clientId: r.clientId,
        name: r.name,
        kind: r.kind,
        status: r.status,
        difficulty: difficultyOf(r.config.difficulty),
        stages: r.stages.map((s) => ({
          routeId: s.routeId,
          name: s.name,
          distanceM: s.distanceM,
          ...(s.gainM !== undefined ? { gainM: s.gainM } : {}),
        })),
        summary: summarize(r.state),
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      }))
  }

  // The recent races list is capped. Only fetch the identifiers and finish
  // dates needed for qualification, plus unfinished championships to resume.
  async championshipHistory(auth0User: Auth0User) {
    const userId = await this.resolveUserId(auth0User)
    return this.repo.createQueryBuilder('race')
      .select('race.id', 'id')
      .addSelect('race.clientId', 'clientId')
      .addSelect('race.status', 'status')
      .addSelect('race.updatedAt', 'updatedAt')
      .addSelect("jsonb_path_query_array(race.results, '$[*].at')", 'stageDates')
      .addSelect("race.config -> 'championship' IS NOT NULL", 'championship')
      .where('race.userId = :userId', { userId })
      .andWhere("(race.status = 'finished' OR jsonb_array_length(race.results) > 0 OR race.config -> 'championship' IS NOT NULL)")
      .getRawMany()
  }

  private async owned(auth0User: Auth0User, id: string): Promise<Race> {
    const userId = await this.resolveUserId(auth0User)
    const race = await this.repo.findOne({ where: { id, userId } })
    if (!race) throw new NotFoundException('Race not found')
    return race
  }

  async findOne(auth0User: Auth0User, id: string): Promise<RaceView> {
    return this.view(await this.owned(auth0User, id))
  }

  /**
   * Add the result of stage n (1-based) and re-apply it to the state. A retried post of a stage
   * already taken answers the race as it is (never applied twice); any other stage than the
   * next one is a 409
   */
  async addStageResult(auth0User: Auth0User, id: string, n: number, dto: StageResultDto): Promise<RaceView> {
    const race = await this.owned(auth0User, id)
    const state = race.state
    if (n <= state.done && race.results.some((r) => r.stage === n)) return this.view(race)
    if (n !== state.done + 1 || n > state.stages) throw new ConflictException(`stage ${n} is not the next stage`)
    const ids = new Set(state.field.riders.map((r) => r.id))
    const rows = dto.results.rows
    if (!rows.every((r) => ids.has(r.id)) || new Set(rows.map((r) => r.id)).size !== rows.length) {
      throw new BadRequestException('result rows must name each field rider once at most')
    }
    for (const key of ['points', 'kom', 'bonusS'] as const) {
      if (!isRiderNumberMap(dto.results[key], ids))
        throw new BadRequestException(`results.${key} must map rider ids to numbers`)
    }
    if (dto.effortH !== undefined && !isRiderNumberMap(dto.effortH, ids)) {
      throw new BadRequestException('effortH must map rider ids to numbers')
    }
    const results: StageResults = {
      rows: rows.map((r) => ({ ...r })),
      points: dto.results.points,
      kom: dto.results.kom,
      bonusS: dto.results.bonusS,
    }
    const next = applyStageResults(state, results, dto.effortH)
    const saved = await this.repo.save({
      ...race,
      state: next,
      status: next.done >= next.stages ? 'finished' : 'active',
      results: [...race.results, { stage: n, rideId: dto.rideId ?? null, results, at: new Date().toISOString() }],
    })
    return this.view(saved)
  }

  async remove(auth0User: Auth0User, id: string): Promise<void> {
    const race = await this.owned(auth0User, id)
    await this.repo.delete({ id: race.id, userId: race.userId })
  }
}

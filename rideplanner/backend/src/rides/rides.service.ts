import { checkProgress, type ProgressDto } from './dto/progress.dto'
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import type { RaceRatingDto } from './dto/race-rating.dto'
import { InjectRepository } from '@nestjs/typeorm'
import { legacyCandidate, recordedPower } from './recorded-power'
import { Between, In, Repository } from 'typeorm'
import { Ride, RideTrack } from './entities/ride.entity'
import { StravaUpload } from '../strava/entities/strava-upload.entity'
import { RideSettings } from './entities/ride-settings.entity'
import type { TrainingPlanDto } from './dto/training-plan.dto'
import type { AroundJournalDto } from './dto/around-journal.dto'
import { CreateRideDto, HistoricalEffortsDto } from './dto/create-ride.dto'
import { UsersService } from '../users/users.service'
import { METRICS } from '../metrics/metrics'

type Auth0User = { auth0Id: string; email?: string; name?: string }

/** Indoor rides (spec C4, C5, E1). Owner only: another rider's ride is a 404, never a 403 */
@Injectable()
export class RidesService {
  constructor(
    @InjectRepository(Ride)
    private readonly repo: Repository<Ride>,
    @InjectRepository(RideSettings)
    private readonly settingsRepo: Repository<RideSettings>,
    private readonly usersService: UsersService,
    @InjectRepository(StravaUpload)
    private readonly uploads: Repository<StravaUpload>,
  ) {}

  private async resolveUserId(auth0User: Auth0User): Promise<string> {
    const user = await this.usersService.createOrUpdateFromAuth0({
      auth0Id: auth0User.auth0Id,
      email: auth0User.email || auth0User.auth0Id,
      name: auth0User.name || auth0User.email || auth0User.auth0Id,
    })
    return user.id
  }

  async create(auth0User: Auth0User, dto: CreateRideDto): Promise<Ride> {
    const userId = await this.resolveUserId(auth0User)
    const existing = await this.repo.findOne({ where: { userId, clientId: dto.clientId } })
    if (existing) return existing
    const t = dto.track
    const n = t.t.length
    const lists: Array<keyof RideTrack> = ['ts', 'd', 'speed', 'w', 'rpm']
    if (lists.some((k) => t[k]?.length !== n) || (t.bpm && t.bpm.length !== n)) {
      throw new BadRequestException('track arrays must all have the same length')
    }
    const { saveHr } = await this.getSettings(auth0User, userId)
    const track: RideTrack = { t: t.t, ts: t.ts, d: t.d, speed: t.speed, w: t.w, rpm: t.rpm }
    const hasHr = saveHr && !!t.bpm && t.bpm.some((b) => b > 0)
    if (hasHr) track.bpm = t.bpm
    const ride = this.repo.create({
      userId,
      clientId: dto.clientId,
      routeKey: dto.routeKey,
      routeId: dto.routeId ?? null,
      startedAt: new Date(dto.startedAt),
      movingS: t.t[n - 1] - t.t[0],
      distanceM: t.d[n - 1] - t.d[0],
      startDist: dto.startDist,
      difficulty: dto.difficulty,
      erg: dto.erg,
      finishedTrainer: dto.finishedTrainer === true && t.w.some(w => w > 0),
      achievements: dto.achievements ?? null,
      hasHr,
      track,
    })
    const saved = await this.repo.save(ride)
    METRICS.ridesSaved.inc()
    return saved
  }

  /** Today reads 14 days. History pages end at the next local midnight.
   * Allow one extra day for DST, then the client trims to 28 local dates. */
  async recent(auth0User: Auth0User, before?: string, period = '28') {
    const now = Date.now()
    const end = before === undefined ? now : Date.parse(before) - 1
    if (
      before !== undefined &&
      (typeof before !== 'string' ||
        !Number.isFinite(end) ||
        new Date(end + 1).toISOString() !== before ||
        end < 0 ||
        end > now + 86400000)
    ) {
      throw new BadRequestException('Invalid history boundary')
    }
    const userId = await this.resolveUserId(auth0User)
    if (!['7', '28', '90', '365'].includes(period)) throw new BadRequestException('Invalid period')
    const days = before === undefined ? 14 : Number(period) + 1
    const rows = await this.repo.find({
      select: { id: true, createdAt: true, routeKey: true, clientId: true, startedAt: true, movingS: true, distanceM: true, achievements: true, finishedTrainer: true },
      where: { userId, startedAt: Between(new Date(end - days * 86_400_000), new Date(Math.min(now, end))) },
      order: { startedAt: 'DESC' },
    })
    // Only look up uploads for this rider's history page. No provider calls or activity IDs.
    const completed = before && rows.length ? await this.uploads.find({
      select: { rideId: true },
      where: { rideId: In(rows.map(row => row.id)), phase: In(['done', 'duplicate']) },
    }) : []
    const exported = new Set(completed.map(job => job.rideId))
    // Only dated history needs legacy export eligibility. Bound memory for year
    // views and never return sample arrays or fetch them for Coach summaries.
    const legacy = new Map<string, ReturnType<typeof recordedPower>>()
    const candidates = before ? rows.filter(legacyCandidate) : []
    for (let i = 0; i < candidates.length; i += 8) {
      const batch = candidates.slice(i, i + 8)
      const tracks = await this.repo.find({
        select: { id: true, track: true },
        where: { userId, id: In(batch.map(r => r.id)) },
      })
      for (const row of batch) {
        const found = tracks.find(r => r.id === row.id)
        if (found) legacy.set(row.id, recordedPower({ ...row, track: found.track }))
      }
    }
    return rows.map(({ id, clientId, startedAt, movingS, distanceM, finishedTrainer, achievements }) => ({
      ...(exported.has(id) && { stravaExported: true }),
      ...(legacy.has(id) && { legacyPower: legacy.get(id) }),
      clientId, startedAt, movingS, distanceM, finishedTrainer,
      ...(achievements && { best: achievements.power, race: achievements.race, review: achievements.review }),
    }))
  }

  /** The rider's rides on one route (by geometry hash, and route id when given), newest first */
  async list(auth0User: Auth0User, routeKey?: string, routeId?: string): Promise<Ride[]> {
    if (!routeKey && !routeId) throw new BadRequestException('routeKey or routeId is required')
    const userId = await this.resolveUserId(auth0User)
    const where: { userId: string; routeKey?: string; routeId?: string } = { userId }
    if (routeKey) where.routeKey = routeKey
    if (routeId) where.routeId = routeId
    const rides = await this.repo.find({ where, order: { startedAt: 'DESC' }, take: 50 })
    return rides.sort((a, b) => +new Date(b.startedAt) - +new Date(a.startedAt))
  }

  async findOne(auth0User: Auth0User, id: string): Promise<Ride> {
    const userId = await this.resolveUserId(auth0User)
    const ride = await this.repo.findOne({ where: { id, userId } })
    if (!ride) throw new NotFoundException('Ride not found')
    return ride
  }

  async remove(auth0User: Auth0User, id: string): Promise<void> {
    const ride = await this.findOne(auth0User, id)
    await this.repo.delete({ id: ride.id, userId: ride.userId })
  }

  async getPlan(auth0User: Auth0User) {
    const userId = await this.resolveUserId(auth0User)
    const row = await this.settingsRepo.findOne({ where: { userId } })
    return { plan: row?.trainingPlan ?? null }
  }

  async setPlan(auth0User: Auth0User, plan: TrainingPlanDto | null) {
    if (plan && plan.rides > plan.days.length) throw new BadRequestException('Select enough riding days')
    const userId = await this.resolveUserId(auth0User)
    // Partial save preserves the rider's separate heart-rate opt-in.
    await this.settingsRepo.save({ userId, trainingPlan: plan })
    return { plan }
  }

  async getProgress(auth: Auth0User, section: string, since?: string) {
    checkProgress(section, {})
    const user = await this.resolveUserId(auth)
    const [row] = await this.repo.query(
      'SELECT revision, CASE WHEN revision::text = $3 THEN NULL ELSE entries END AS entries FROM rider_progress WHERE user_id = $1 AND section = $2',
      [user, section, since ?? ''],
    )
    return row ?? { revision: 0, entries: {} }
  }

  // Only update the revision the client merged. A concurrent writer forces a fresh merge.
  async putProgress(auth: Auth0User, section: string, dto: ProgressDto) {
    checkProgress(section, dto.entries)
    const user = await this.resolveUserId(auth)
    const rows = await this.repo.query(
      `INSERT INTO rider_progress (user_id, section, revision, entries) VALUES ($1, $2, 1, $3)
       ON CONFLICT (user_id, section) DO UPDATE SET revision = rider_progress.revision + 1,
         entries = rider_progress.entries || EXCLUDED.entries
       WHERE rider_progress.revision = $4
         AND octet_length((rider_progress.entries || EXCLUDED.entries)::text) <= $5
       RETURNING revision`,
      [user, section, JSON.stringify(dto.entries), dto.revision, (section === 'photos' ? 16 : 5) * 1024 * 1024],
    )
    if (!rows.length) throw new ConflictException('Progress changed')
    return rows[0]
  }

  async achievements(auth: Auth0User) {
    const userId = await this.resolveUserId(auth)
    return this.repo.find({
      select: { id: true, createdAt: true, routeKey: true, clientId: true, startedAt: true, movingS: true, distanceM: true, achievements: true },
      where: { userId },
    })
  }

  // Only enrich existing rides uploaded by this account before summary sync.
  async restoreAchievements(auth: Auth0User, dto: HistoricalEffortsDto) {
    const userId = await this.resolveUserId(auth)
    await this.repo.query(
      `UPDATE rides SET achievements = item - 'clientId'
       FROM jsonb_array_elements($2::jsonb) AS item
       WHERE user_id = $1 AND client_id = item->>'clientId' AND achievements IS NULL`,
      [userId, JSON.stringify(dto.rides)],
    )
  }

  /** Merge offline results by finish timestamp. Lock even on the first
   * upload, when there is no ride_settings row to lock yet. */
  async syncRating(auth0User: Auth0User, dto: RaceRatingDto) {
    const userId = await this.resolveUserId(auth0User)
    return this.settingsRepo.manager.transaction(async manager => {
      await manager.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [userId])
      const row = await manager.findOneBy(RideSettings, { userId })
      const now = Date.now()
      const recent = [...dto.efforts, ...(row?.raceEfforts ?? [])]
        .filter(e => e.at > now - 90 * 86400_000 && e.at <= now + 300_000)
      const unique = new Map(recent.map(e => [e.at, e]))
      const efforts = [...unique.values()].sort((a, b) => a.at - b.at).slice(-8)
      if (dto.efforts.length) await manager.save(RideSettings, { userId, raceEfforts: efforts })
      return { efforts }
    })
  }

  async getAround(auth0User: Auth0User) {
    const userId = await this.resolveUserId(auth0User)
    const row = await this.settingsRepo.findOne({ where: { userId } })
    return { journal: row?.aroundJournal ?? null }
  }

  /** Keeps the journal that has ridden further: a stale tab never rewinds another browser's ride */
  async setAround(auth0User: Auth0User, journal: AroundJournalDto) {
    const userId = await this.resolveUserId(auth0User)
    const row = await this.settingsRepo.findOne({ where: { userId } })
    const saved = row?.aroundJournal
    if (saved && saved.metres > journal.metres) return { journal: saved }
    // Partial save preserves the plan and the heart-rate opt-in
    await this.settingsRepo.save({ userId, aroundJournal: journal })
    return { journal }
  }

  async getSettings(auth0User: Auth0User, knownUserId?: string): Promise<{ saveHr: boolean }> {
    const userId = knownUserId ?? (await this.resolveUserId(auth0User))
    const s = await this.settingsRepo.findOne({ where: { userId } })
    return { saveHr: !!s?.saveHr }
  }

  /** Turning the opt-in off deletes the heart rate already stored on every ride (E1) */
  async setSettings(auth0User: Auth0User, saveHr: boolean): Promise<{ saveHr: boolean }> {
    const userId = await this.resolveUserId(auth0User)
    await this.settingsRepo.save({ userId, saveHr })
    if (!saveHr) {
      const withHr = await this.repo.find({ where: { userId, hasHr: true } })
      for (const ride of withHr) {
        const track = { ...ride.track }
        delete track.bpm
        await this.repo.save({ ...ride, track, hasHr: false })
      }
    }
    return { saveHr }
  }
}

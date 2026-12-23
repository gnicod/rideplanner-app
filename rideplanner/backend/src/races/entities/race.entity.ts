import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm'
import type { StageRaceState, StageResults } from '../race-state'

/** One stage of a race: the planner route, with a profile snapshot taken at creation */
export interface RaceStage {
  routeId: string
  name: string
  distanceM: number
  gainM?: number
  /** [distance m, elevation m] */
  profile: [number, number][]
  /** 'itt': an individual time trial stage; a road stage when absent */
  format?: 'road' | 'itt'
}

/** A ridden stage as the client posted it, plus when the server took it */
export interface StageResultRecord {
  stage: number
  rideId: string | null
  results: StageResults
  at: string
}

export type RaceStatus = 'active' | 'finished'

/**
 * A one-day or stage race against AI riders (ride-app-plan.md A2). The simulation runs on the
 * client; the server stores the setup, the stage list and the state, and re-applies each
 * posted stage result to the state (race-state.ts). Owner only
 */
@Entity('races')
@Unique('UQ_races_user_client', ['userId', 'clientId'])
export class Race {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ name: 'user_id' })
  @Index('IDX_races_user_id')
  userId: string

  @Column({ name: 'client_id', length: 64 })
  clientId: string

  @Column({ length: 80 })
  name: string

  /** 'one-day' | 'stage' */
  @Column({ length: 16 })
  kind: string

  @Column({ length: 16, default: 'active' })
  status: RaceStatus

  @Column({ type: 'jsonb' })
  config: Record<string, unknown>

  @Column({ type: 'jsonb' })
  stages: RaceStage[]

  @Column({ type: 'jsonb' })
  state: StageRaceState

  @Column({ type: 'jsonb' })
  results: StageResultRecord[]

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date
}

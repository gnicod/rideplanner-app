import type { RaceEffortDto } from '../dto/race-rating.dto'
import type { TrainingPlanDto } from '../dto/training-plan.dto'
import type { AroundJournalDto } from '../dto/around-journal.dto'
import { Entity, Column, PrimaryColumn, UpdateDateColumn } from 'typeorm'

/** Per-rider ride privacy: heart rate reaches the account only with this opt-in (E1) */
@Entity('ride_settings')
export class RideSettings {
  @PrimaryColumn({ name: 'user_id' })
  userId: string

  @Column({ name: 'save_hr', default: false })
  saveHr: boolean

  @Column({ name: 'training_plan', type: 'jsonb', nullable: true })
  trainingPlan: TrainingPlanDto | null

  /** Around the world: where the rider stopped, so any browser resumes there */
  @Column({ name: 'around_journal', type: 'jsonb', nullable: true })
  aroundJournal: AroundJournalDto | null

  @Column({ name: 'race_efforts', type: 'jsonb', nullable: true })
  raceEfforts: RaceEffortDto[] | null

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date
}

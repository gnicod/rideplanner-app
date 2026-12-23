import { Column, Entity, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm'
import { User } from '../../users/entities/user.entity'

@Entity('rider_progress')
export class RiderProgress {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId: string

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User

  @PrimaryColumn({ length: 10 })
  section: string

  @Column()
  revision: number

  @Column({ type: 'jsonb' })
  entries: Record<string, string>
}

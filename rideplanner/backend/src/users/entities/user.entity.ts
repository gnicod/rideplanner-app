import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm'

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ unique: true, name: 'auth0_id' })
  @Index()
  auth0Id: string

  @Column({ unique: true })
  email: string

  @Column()
  name: string

  /** The rider's FTP, W (the Ride app's Garage); null = the planner's default rider */
  @Column({ name: 'ftp_w', type: 'integer', nullable: true })
  ftpW: number | null

  /** The rider's weight, kg; null = the default rider's */
  @Column({ name: 'weight_kg', type: 'double precision', nullable: true })
  weightKg: number | null

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date
}

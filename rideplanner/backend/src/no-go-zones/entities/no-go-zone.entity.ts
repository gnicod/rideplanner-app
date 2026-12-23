import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, ManyToOne, JoinColumn, Index } from 'typeorm'
import { User } from '../../users/entities/user.entity'

@Entity('no_go_zones')
export class NoGoZone {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ name: 'user_id' })
  @Index()
  userId: string

  @ManyToOne(() => User)
  @JoinColumn({ name: 'user_id' })
  user: User

  @Column({ nullable: true })
  name: string

  @Column()
  profile: string

  @Column({
    type: 'geometry',
    spatialFeatureType: 'Polygon',
    srid: 4326,
  })
  @Index({ spatial: true })
  geometry: object

  // Circular approximation for BRouter nogos parameter (lon,lat,radius)
  @Column({ type: 'double precision', name: 'center_lng' })
  centerLng: number

  @Column({ type: 'double precision', name: 'center_lat' })
  centerLat: number

  @Column({ type: 'double precision', name: 'radius_meters' })
  radiusMeters: number

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date
}

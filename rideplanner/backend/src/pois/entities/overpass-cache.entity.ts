import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, Index } from 'typeorm'

@Entity('overpass_cache')
export class OverpassCache {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ unique: true, name: 'cache_key' })
  @Index()
  cacheKey: string

  @Column({ type: 'jsonb' })
  results: any[]

  @Column({
    type: 'geometry',
    spatialFeatureType: 'Polygon',
    srid: 4326,
  })
  @Index({ spatial: true })
  bbox: object

  @Column({ type: 'varchar', array: true })
  categories: string[]

  @Column({ type: 'integer', default: 0, name: 'hit_count' })
  hitCount: number

  @Column({ name: 'expires_at' })
  @Index()
  expiresAt: Date

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date
}

import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm'
import { User } from '../../users/entities/user.entity'
import type { CheckSummary, ElevationSource, StageSplit } from '../../shared/types'

@Entity('routes')
export class Route {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ name: 'user_id' })
  @Index()
  userId: string

  @ManyToOne(() => User)
  @JoinColumn({ name: 'user_id' })
  user: User

  @Column()
  name: string

  @Column({ type: 'text', nullable: true })
  description: string

  @Column({
    type: 'geometry',
    spatialFeatureType: 'LineString',
    srid: 4326,
  })
  @Index({ spatial: true })
  geometry: object

  @Column({ type: 'jsonb' })
  coordinates: [number, number, number][] // [lng, lat, elevation]

  @Column({ type: 'jsonb', name: 'elevation_data' })
  elevationData: Array<{
    distance: number
    elevation: number
    lat: number
    lng: number
  }>

  @Column({ type: 'double precision', name: 'total_distance' })
  totalDistance: number

  @Column({ type: 'integer', name: 'elevation_gain', default: 0 })
  elevationGain: number

  @Column()
  provider: 'brouter' | 'osrm' | 'valhalla'

  @Column()
  profile: 'cycling' | 'road' | 'gravel' | 'mtb' | 'foot'

  /**
   * Multi-day split: where each day ends, in metres along the route, sorted ascending.
   * N splits = N + 1 days. `name` is the overnight stop, `departure` ('HH:MM') the start
   * time of the day that begins there. Null = a one-day route
   */
  @Column({ type: 'jsonb', nullable: true })
  stages: StageSplit[] | null

  /**
   * Where the heights came from on a line we didn't route (a file): 'dem' (the map terrain,
   * no steepest-500 m is ever measured on them), 'file' (the file's own). Null = routed
   */
  @Column({ type: 'varchar', length: 8, name: 'elevation_source', nullable: true })
  elevationSource: ElevationSource | null

  /** The Route Check the route was saved from, for the share link's Check card. Null = none */
  @Column({ type: 'jsonb', name: 'check_summary', nullable: true })
  checkSummary: CheckSummary | null

  @Column({ name: 'is_public', default: false })
  isPublic: boolean

  /**
   * Unlisted share link: anyone holding this token can read the route (and its POIs/notes),
   * even when it is private. Null means no link. `select: false` keeps it out of every
   * query unless a query asks for it on purpose (owner list, token lookup)
   */
  @Column({ type: 'uuid', name: 'share_token', nullable: true, unique: true, select: false })
  shareToken: string | null

  @Column({ type: 'bytea', nullable: true, name: 'original_fit_data' })
  originalFitData: Buffer

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date
}

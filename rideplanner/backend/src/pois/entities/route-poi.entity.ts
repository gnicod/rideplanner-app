import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, ManyToOne, JoinColumn, Index, Unique } from 'typeorm'
import { Route } from '../../routes/entities/route.entity'

@Entity('route_pois')
@Unique(['routeId', 'poiId'])
export class RoutePoi {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ name: 'route_id' })
  @Index()
  routeId: string

  @ManyToOne(() => Route)
  @JoinColumn({ name: 'route_id' })
  route: Route

  @Column({ name: 'poi_id' })
  poiId: string // OSM ID like "node-123456"

  @Column({ name: 'poi_name' })
  poiName: string

  @Column()
  category:
    | 'water'
    | 'bicycle'
    | 'mountain'
    | 'rest'
    | 'viewpoint'
    | 'danger'
    | 'firstaid'
    | 'sprint'
    | 'generic'
    | 'food'
    | 'feed'
    | 'meeting'
    | 'toilets'

  @Column({ type: 'varchar', nullable: true })
  kind: string | null

  /** Free-text route note on custom POIs. Nullable and additive: prod runs synchronize */
  @Column({ type: 'varchar', length: 200, nullable: true })
  note: string | null

  /** Raw OSM opening_hours tag. Nullable and additive: prod runs synchronize */
  @Column({ type: 'varchar', length: 255, name: 'opening_hours', nullable: true })
  openingHours: string | null

  @Column({
    type: 'geometry',
    spatialFeatureType: 'Point',
    srid: 4326,
  })
  location: object

  @Column({ type: 'double precision', name: 'distance_from_route' })
  distanceFromRoute: number

  @Column({ type: 'double precision', name: 'distance_along_route' })
  distanceAlongRoute: number

  @Column({ type: 'integer', name: 'course_point_type' })
  coursePointType: number

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date
}

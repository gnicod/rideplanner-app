import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, Index } from 'typeorm'

@Entity('shared_pois')
export class SharedPoi {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ name: 'user_auth0_id' })
  @Index()
  userAuth0Id: string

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

  @Column({ type: 'double precision' })
  lat: number

  @Column({ type: 'double precision' })
  lng: number

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date
}

import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, ManyToOne, JoinColumn, Index } from 'typeorm'
import { Route } from './route.entity'

/**
 * One labelled unlisted share link of a route ("Riders", "Staff"). Anyone holding the token
 * can read the route and its POIs until the link is revoked or expires.
 * Privacy: only aggregate counters, never an IP address or a user agent
 */
@Entity('route_share_links')
export class RouteShareLink {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ type: 'uuid', name: 'route_id' })
  @Index()
  routeId: string

  @ManyToOne(() => Route, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'route_id' })
  route: Route

  @Column({ type: 'uuid', unique: true })
  token: string

  @Column({ type: 'varchar', length: 40 })
  label: string

  /** Null: never expires */
  @Column({ type: 'timestamptz', name: 'expires_at', nullable: true })
  expiresAt: Date | null

  @Column({ type: 'integer', name: 'open_count', default: 0 })
  openCount: number

  @Column({ type: 'timestamptz', name: 'last_opened_at', nullable: true })
  lastOpenedAt: Date | null

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date

  /** Null: live. Revoked links stay as rows so a token is never reissued or re-migrated */
  @Column({ type: 'timestamptz', name: 'revoked_at', nullable: true })
  revokedAt: Date | null
}

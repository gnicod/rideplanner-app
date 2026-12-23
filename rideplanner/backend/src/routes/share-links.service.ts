import { randomUUID } from 'crypto'
import { BadRequestException, GoneException, Injectable, Logger, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { Route } from './entities/route.entity'
import { RouteShareLink } from './entities/route-share-link.entity'
import { CreateShareLinkDto, UpdateShareLinkDto } from './dto/share-link.dto'
import { RoutesService } from './routes.service'

type Auth0User = { auth0Id: string; email?: string; name?: string }

/** Error code of the 410 an expired link answers, so the viewer can say "expired" */
export const LINK_EXPIRED = 'LINK_EXPIRED'

/** Upper bound of live links per route: a team needs a handful, not hundreds */
export const MAX_ACTIVE_LINKS = 20

/** Label given to links created without one (old clients, links migrated from routes.share_token) */
export const DEFAULT_LINK_LABEL = 'Link'

/** What the owner sees for one link. Only the owner endpoints return it */
export interface ShareLinkView {
  id: string
  label: string
  token: string
  expiresAt: Date | null
  expired: boolean
  openCount: number
  lastOpenedAt: Date | null
  createdAt: Date
}

const isExpired = (link: Pick<RouteShareLink, 'expiresAt'>, now = new Date()) =>
  link.expiresAt != null && new Date(link.expiresAt).getTime() <= now.getTime()

export interface LinkCounts {
  active: number
  unopened: number
}

const isActive = (link: Pick<RouteShareLink, 'expiresAt' | 'revokedAt'>, now = new Date()) =>
  link.revokedAt == null && !isExpired(link, now)

/**
 * Several labelled share links per route. Every write goes through RoutesService.findOwned,
 * so the access rule (404 private / 403 public write) stays in one place
 */
@Injectable()
export class ShareLinksService {
  private readonly logger = new Logger(ShareLinksService.name)

  constructor(
    @InjectRepository(RouteShareLink)
    private readonly linkRepository: Repository<RouteShareLink>,
    @InjectRepository(Route)
    private readonly routeRepository: Repository<Route>,
    private readonly routesService: RoutesService,
  ) {}

  private toView(link: RouteShareLink): ShareLinkView {
    return {
      id: link.id,
      label: link.label,
      token: link.token,
      expiresAt: link.expiresAt,
      expired: isExpired(link),
      openCount: link.openCount ?? 0,
      lastOpenedAt: link.lastOpenedAt ?? null,
      createdAt: link.createdAt,
    }
  }

  private parseExpiry(value: string | null | undefined): Date | null {
    if (value == null) return null
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) throw new BadRequestException('expiresAt must be a date')
    if (date.getTime() <= Date.now()) throw new BadRequestException('expiresAt must be in the future')
    return date
  }

  /** The route's links that are not revoked (expired ones included, flagged), oldest first */
  async list(routeId: string, auth0User: Auth0User): Promise<ShareLinkView[]> {
    await this.routesService.findOwned(routeId, auth0User)
    const links = await this.linkRepository.find({ where: { routeId }, order: { createdAt: 'ASC' } })
    return links.filter((l) => l.revokedAt == null).map((l) => this.toView(l))
  }

  async create(routeId: string, auth0User: Auth0User, dto: CreateShareLinkDto): Promise<ShareLinkView> {
    await this.routesService.findOwned(routeId, auth0User)
    const expiresAt = this.parseExpiry(dto.expiresAt)
    const existing = await this.linkRepository.find({ where: { routeId } })
    if (existing.filter((l) => isActive(l)).length >= MAX_ACTIVE_LINKS) {
      throw new BadRequestException(`A route can have at most ${MAX_ACTIVE_LINKS} active links`)
    }
    const link = this.linkRepository.create({
      routeId,
      token: randomUUID(),
      label: dto.label,
      expiresAt,
      openCount: 0,
      lastOpenedAt: null,
      revokedAt: null,
      createdAt: new Date(),
    })
    return this.toView(await this.linkRepository.save(link))
  }

  /** Owner's live (not revoked) link of this route, or 404 */
  private async findOwnedLink(routeId: string, linkId: string, auth0User: Auth0User): Promise<RouteShareLink> {
    await this.routesService.findOwned(routeId, auth0User)
    const link = await this.linkRepository.findOne({ where: { id: linkId, routeId } })
    if (!link || link.revokedAt != null) throw new NotFoundException('Share link not found')
    return link
  }

  async update(routeId: string, linkId: string, auth0User: Auth0User, dto: UpdateShareLinkDto): Promise<ShareLinkView> {
    const link = await this.findOwnedLink(routeId, linkId, auth0User)
    if (dto.label !== undefined) link.label = dto.label
    if (dto.expiresAt !== undefined) link.expiresAt = this.parseExpiry(dto.expiresAt)
    return this.toView(await this.linkRepository.save(link))
  }

  async revoke(routeId: string, linkId: string, auth0User: Auth0User): Promise<void> {
    const link = await this.findOwnedLink(routeId, linkId, auth0User)
    await this.linkRepository.update({ id: link.id }, { revokedAt: new Date() })
    await this.clearLegacyToken(routeId, link.token)
  }

  /** Going Private: every link of the route stops working */
  async revokeAll(routeId: string, auth0User: Auth0User): Promise<void> {
    await this.routesService.findOwned(routeId, auth0User)
    const links = await this.linkRepository.find({ where: { routeId } })
    const now = new Date()
    for (const link of links.filter((l) => l.revokedAt == null)) {
      await this.linkRepository.update({ id: link.id }, { revokedAt: now })
    }
    await this.routeRepository.update({ id: routeId }, { shareToken: null })
  }

  /**
   * Old clients' POST /routes/:id/share-link: a new default-labelled link.
   * Returns the old response shape
   */
  async createLegacy(routeId: string, auth0User: Auth0User): Promise<{ shareToken: string }> {
    const link = await this.create(routeId, auth0User, { label: DEFAULT_LINK_LABEL })
    return { shareToken: link.token }
  }

  /**
   * routes.share_token is only kept so a rollback still finds the old links. Clear it when
   * its link is revoked, so a rollback can't bring a revoked link back
   */
  private async clearLegacyToken(routeId: string, token: string): Promise<void> {
    await this.routeRepository.update({ id: routeId, shareToken: token }, { shareToken: null })
  }

  /**
   * The route behind a token, public or not. Unknown or revoked: 404 (don't say which).
   * Expired: 410 with code LINK_EXPIRED. `countOpen` bumps the link's counters: the route
   * read does, the POI read doesn't, so one visit counts once. Counters only, no IP or UA.
   * `previewBy`: the logged-in reader asked for a preview (`?preview=1`). The open is skipped
   * only when that reader owns the route, so a rider can't opt out by adding the param
   */
  async resolve(
    token: string,
    { countOpen = false, previewBy = null }: { countOpen?: boolean; previewBy?: Auth0User | null } = {},
  ): Promise<Route> {
    const link = await this.linkRepository.findOne({ where: { token } })
    if (!link || link.revokedAt != null) throw new NotFoundException('Route not found')
    if (isExpired(link)) {
      throw new GoneException({ statusCode: 410, code: LINK_EXPIRED, message: 'This share link has expired' })
    }
    const route = await this.routeRepository.findOne({ where: { id: link.routeId } })
    if (!route) throw new NotFoundException('Route not found')
    if (countOpen && !(previewBy && (await this.routesService.isOwnedBy(route, previewBy)))) {
      await this.recordOpen(link.id)
    }
    return route
  }

  /** One UPDATE by primary key; a failure is logged and never blocks the viewer */
  private async recordOpen(linkId: string): Promise<void> {
    try {
      await this.linkRepository.update({ id: linkId }, { openCount: () => 'open_count + 1', lastOpenedAt: new Date() })
    } catch (err) {
      this.logger.warn(`Could not count a share link open: ${(err as Error).message}`)
    }
  }

  /**
   * Live links per route for the owner's list: `active` drives Private / Link / Public,
   * `unopened` is the live links nobody opened yet. Aggregate counts only, never tokens
   */
  async linkCounts(routeIds: string[]): Promise<Map<string, LinkCounts>> {
    const counts = new Map<string, LinkCounts>()
    if (routeIds.length === 0) return counts
    const links = await this.linkRepository.find({
      where: routeIds.map((routeId) => ({ routeId })),
      select: ['id', 'routeId', 'expiresAt', 'revokedAt', 'openCount'],
    })
    const now = new Date()
    for (const link of links) {
      if (!isActive(link, now)) continue
      const c = counts.get(link.routeId) ?? { active: 0, unopened: 0 }
      c.active += 1
      if (!link.openCount) c.unopened += 1
      counts.set(link.routeId, c)
    }
    return counts
  }
}

import { BadRequestException, Body, Controller, Delete, Get, Header, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common'
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto'
import type { Request, Response } from 'express'
import { DataSource, LessThan, MoreThan } from 'typeorm'
import { McpEndpoint } from '../auth/guards/hosted.guard'
import { UsersService } from '../users/users.service'
import { Credential, type Client, type Consent, type Grant } from './mcp.entity'

export const issuer = 'https://rideplanner.app'
export const resource = issuer + '/mcp'
const base = issuer + '/api/v1/mcp'
const scopes = ['ride:read', 'ride:write']
const random = () => randomBytes(32).toString('base64url')
export const digest = (s: string) => createHash('sha256').update(s).digest('base64url')
const after = (seconds: number) => new Date(Date.now() + seconds * 1000)
const valid = (s: unknown, max = 2048): s is string => typeof s === 'string' && s.length > 0 && s.length <= max
const bad = (error = 'invalid_request'): never => { throw new BadRequestException({ error }) }
type Account = { user: { auth0Id: string; email?: string; name?: string } }

export function safeCallback(raw: string) {
  if (!valid(raw) || !/^https?:\/\//.test(raw) || /[\s#\\]/.test(raw)) return false
  try {
    const url = new URL(raw)
    if (url.username || url.password || ['code', 'state', 'error', 'iss'].some(k => url.searchParams.has(k))) return false
    return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  } catch { return false }
}

@Controller('mcp')
export class OAuthController {
  constructor(private db: DataSource, private users: UsersService) {}

  @Get('resource') @McpEndpoint()
  metadata() {
    return { resource, authorization_servers: [issuer], scopes_supported: scopes, bearer_methods_supported: ['header'] }
  }

  @Get('issuer') @McpEndpoint()
  discovery() {
    return {
      issuer, authorization_endpoint: base + '/authorize', token_endpoint: base + '/token',
      registration_endpoint: base + '/register', response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'], scopes_supported: scopes,
      token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
      code_challenge_methods_supported: ['S256'],
    }
  }

  @Post('register') @McpEndpoint() @Header('Cache-Control', 'no-store')
  async register(@Body() body: Record<string, unknown> = {}) {
    const redirects = body?.redirect_uris
    const method = body?.token_endpoint_auth_method ?? 'none'
    if (!Array.isArray(redirects) || !redirects.length || redirects.length > 10 || !redirects.every(safeCallback) ||
        typeof method !== 'string' || !this.discovery().token_endpoint_auth_methods_supported.includes(method)) return bad('invalid_client_metadata')
    const name = valid(body.client_name, 80) ? body.client_name.replace(/[\p{C}]/gu, '') : new URL(redirects[0]).hostname
    const id = random()
    const secret = method === 'none' ? undefined : random()
    await this.db.getRepository(Credential).delete({ expires: LessThan(new Date()) })
    await this.db.getRepository(Credential).insert({
      kind: 'client', id, data: { name, redirects, method, secret: secret && digest(secret) }, expires: after(365 * 86400),
    })
    return { client_id: id, client_name: name, redirect_uris: redirects, token_endpoint_auth_method: method,
      ...(secret && { client_secret: secret, client_secret_expires_at: Math.floor(Date.now()/1000) + 365 * 86400 }),
      grant_types: ['authorization_code','refresh_token'], response_types: ['code'] }
  }

  private async client(id: string) {
    if (!valid(id, 64)) return bad('invalid_client')
    const row = await this.db.getRepository(Credential).findOneBy({ id, kind: 'client', expires: MoreThan(new Date()) })
    if (!row) return bad('invalid_client')
    return row.data as Client
  }

  @Get('authorize') @McpEndpoint()
  async authorize(@Query() q: Record<string, string>, @Res() res: Response) {
    const client = await this.client(q.client_id)
    if (!client.redirects.includes(q.redirect_uri) || q.response_type !== 'code' ||
        q.code_challenge_method !== 'S256' || !valid(q.code_challenge) || !/^[\w-]{43}$/.test(q.code_challenge) ||
        (q.state !== undefined && !valid(q.state)) || (q.resource !== undefined && q.resource !== resource)) return bad()
    if (q.scope !== undefined && (!valid(q.scope) || q.scope.split(' ').some(s => !scopes.includes(s)) ||
        !q.scope.split(' ').includes('ride:read'))) return bad('invalid_scope')
    const id = random()
    const data: Consent = { client: q.client_id, name: client.name, redirect: q.redirect_uri, challenge: q.code_challenge,
      state: q.state ?? '', write: q.scope === undefined || q.scope.split(' ').includes('ride:write') }
    const repo = this.db.getRepository(Credential)
    await repo.delete({ expires: LessThan(new Date()) })
    await repo.insert({ id: digest(id), kind: 'pending', data, expires: after(600) })
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' })
    res.redirect(issuer + '/ride/?mcpConsent=' + id)
  }

  // Account endpoints retain the global Auth0 guard. No MCP token can consent or manage grants.
  @Get('requests/:id') @Header('Cache-Control', 'no-store')
  async request(@Param('id') id: string) {
    const row = await this.db.getRepository(Credential).findOneBy({ id: digest(id), kind: 'pending', expires: MoreThan(new Date()) })
    if (!row) return bad()
    const { name, redirect, write } = row.data as Consent
    return { name, origin: new URL(redirect).origin, write }
  }

  @Post('requests/:id') @Header('Cache-Control', 'no-store')
  async decide(@Req() req: Account, @Param('id') id: string, @Body() body: { allow: boolean; write: boolean }) {
    if (typeof body?.allow !== 'boolean' || typeof body.write !== 'boolean') return bad()
    const { auth0Id, email, name } = req.user
    const user = body.allow ? (await this.users.findByAuth0Id(auth0Id) ??
      await this.users.createOrUpdateFromAuth0({ auth0Id, email: email || auth0Id, name: name || email || auth0Id })) : null
    return this.db.transaction(async tx => {
      const row = await tx.findOne(Credential, { where: { id: digest(id), kind: 'pending', expires: MoreThan(new Date()) }, lock: { mode: 'pessimistic_write' } })
      if (!row) return bad()
      const data = row.data as Consent
      if (body.write && !data.write) return bad('invalid_scope')
      await tx.delete(Credential, row.id)
      const callback = new URL(data.redirect)
      if (data.state) callback.searchParams.set('state', data.state)
      if (user) {
        const code = random()
        await tx.insert(Credential, { id: digest(code), kind: 'code', owner: user.id,
          data: { ...data, write: body.write }, expires: after(90) })
        callback.searchParams.set('code', code)
      } else callback.searchParams.set('error', 'access_denied')
      return { redirect: callback.href }
    })
  }

  @Post('token') @HttpCode(200) @McpEndpoint() @Header('Cache-Control', 'no-store')
  async token(@Req() req: Request, @Body() b: Record<string, string> = {}) {
    if (!b || (b.resource !== undefined && b.resource !== resource)) return bad('invalid_target')
    const basic = req.headers.authorization?.match(/^Basic (.+)$/i)
    const [id, secret] = basic ? Buffer.from(basic[1], 'base64').toString().split(':') : [b.client_id, b.client_secret]
    const client = await this.client(id)
    if (client.secret && (!valid(secret) || !timingSafeEqual(Buffer.from(client.secret), Buffer.from(digest(secret))) ||
        Boolean(basic) !== (client.method === 'client_secret_basic'))) return bad('invalid_client')
    const refresh = b.grant_type === 'refresh_token'
    if (!refresh && b.grant_type !== 'authorization_code') return bad('unsupported_grant_type')
    const key = refresh ? b.refresh_token : b.code
    if (!valid(key, 64)) return bad('invalid_grant')
    const result = await this.db.transaction(async tx => {
      const row = await tx.findOne(Credential, { where: { id: digest(key), expires: MoreThan(new Date()) }, lock: { mode: 'pessimistic_write' } })
      if (!row || !row.owner) return null
      const data = row.data as Consent
      if (data.client !== id) return null
      if (refresh && row.kind === 'spent' && row.family) {
        await tx.delete(Credential, { family: row.family, kind: 'grant' })
        return null
      }
      if (row.kind !== (refresh ? 'grant' : 'code')) return null
      if (!refresh && (b.redirect_uri !== data.redirect || !valid(b.code_verifier) ||
          !/^[a-zA-Z0-9._~-]{43,128}$/.test(b.code_verifier) || digest(b.code_verifier) !== data.challenge)) return null
      const grant: Grant = { name: data.name, client: id, redirect: data.redirect, write: data.write }
      const access = random(), next = random()
      if (refresh) await tx.update(Credential, row.id, { kind: 'spent', access: null, until: null })
      else await tx.delete(Credential, row.id)
      await tx.insert(Credential, { id: digest(next), kind: 'grant', family: row.family ?? random(),
        owner: row.owner, data: grant, access: digest(access), until: after(3600), expires: refresh ? row.expires : after(90 * 86400) })
      return { access_token: access, token_type: 'Bearer', expires_in: 3600, refresh_token: next,
        scope: data.write ? scopes.join(' ') : scopes[0] }
    })
    return result ?? bad('invalid_grant')
  }

  @Get('connections') @Header('Cache-Control', 'no-store')
  async connections(@Req() req: Account) {
    const user = await this.users.findByAuth0Id(req.user.auth0Id)
    if (!user) return []
    const rows = await this.db.getRepository(Credential).findBy({ kind: 'grant', owner: user.id, expires: MoreThan(new Date()) })
    return rows.map(row => {
      const { name, redirect, write } = row.data as Grant
      return { id: row.family, name, origin: new URL(redirect).origin, write, expires: row.expires }
    })
  }

  @Delete('connections/:id') @HttpCode(204)
  async revoke(@Req() req: Account, @Param('id') family: string) {
    const user = await this.users.findByAuth0Id(req.user.auth0Id)
    if (user) await this.db.transaction(async tx => {
      await tx.query('SELECT id FROM mcp_credentials WHERE family=$1 AND owner=$2 FOR UPDATE', [family, user.id])
      await tx.delete(Credential, { family, owner: user.id })
    })
  }
}

// Run after nest build with MCP_TEST_DATABASE_URL pointing to an empty disposable Postgres database.
const assert = require('node:assert/strict')
const { DataSource } = require('typeorm')
const { randomBytes } = require('node:crypto')
const { User } = require('../dist/users/entities/user.entity')
const { UsersService } = require('../dist/users/users.service')
const { Credential } = require('../dist/mcp/mcp.entity')
const { RideSettings } = require('../dist/rides/entities/ride-settings.entity')
const { OAuthController, digest, resource } = require('../dist/mcp/oauth.controller')
const { McpController } = require('../dist/mcp/mcp.controller')
const { McpCredentials1792400000000 } = require('../dist/migrations/1792400000000-McpCredentials')

async function test() {
  const url = process.env.MCP_TEST_DATABASE_URL
  assert.ok(url)
  const db = await new DataSource({ type: 'postgres', url, entities: [User, RideSettings, Credential] }).initialize()
  try {
    assert.equal((await db.query("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='public'"))[0].count, '0')
    await db.synchronize()
    const migration = new McpCredentials1792400000000()
    await migration.down(db)
    await migration.up(db)
    const oauth = new OAuthController(db, new UsersService(db.getRepository(User)))
    const mcp = new McpController(db)
    const redirect_uri = 'http://127.0.0.1:8123/callback'
    const { client_id } = await oauth.register({ redirect_uris: [redirect_uri] })
    const alice = { user: { auth0Id: 'alice' } }, bob = { user: { auth0Id: 'bob' } }
    const verifier = randomBytes(32).toString('base64url')
    const q = { client_id, redirect_uri, resource, response_type: 'code', state: 'check',
      code_challenge_method: 'S256', code_challenge: digest(verifier) }
    const req = { headers: {} }
    async function issue(account, write) {
      let id
      await oauth.authorize(q, { set() {}, redirect(url) { id = new URL(url).searchParams.get('mcpConsent') } })
      const decision = { allow: true, write }
      const { redirect } = await oauth.decide(account, id, decision)
      await assert.rejects(oauth.decide(account, id, decision))
      const params = new URL(redirect).searchParams
      assert.equal(params.get('state'), q.state)
      const grant = { grant_type: 'authorization_code', client_id, resource, redirect_uri,
        code: params.get('code'), code_verifier: verifier }
      await assert.rejects(oauth.token(req, { ...grant, code_verifier: 'x'.repeat(43) }))
      await assert.rejects(oauth.token(req, { ...grant, resource: 'https://other.invalid' }))
      const tokens = await oauth.token(req, grant)
      await assert.rejects(oauth.token(req, grant))
      return tokens
    }
    function call(tokens, name, args = {}) {
      return mcp.call({ headers: { authorization: 'Bearer ' + tokens.access_token }, get() {},
        body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } } },
        { set() {}, status(n) { this.code = n; return this }, json(b) { return this.code === 401 ? 401 : b.result.isError ? 'error' : JSON.parse(b.result.content[0].text) } })
    }
    await assert.rejects(oauth.authorize({ ...q, redirect_uri: redirect_uri + 'x' }, {}))
    const a = await issue(alice, true), b = await issue(bob, false)
    const args = { goal: 'ftp', availability: { mon: 20, wed: 30, fri: 45 }, rides: 3, minutes: 30, startsOn: '2026-12-28', save: true }
    assert.equal(await call(b, 'ride_plan_week', args), 'error')
    assert.equal((await call(a, 'ride_plan_week', { ...args, save: false })).saved, false)
    assert.equal((await call(a, 'ride_get_week')).plan, null)
    assert.equal((await call(a, 'ride_plan_week', args)).saved, true)
    assert.equal((await call(a, 'ride_get_week')).plan.dayMinutes[4], 45)
    assert.equal((await call(b, 'ride_get_week')).plan, null)
    const refresh = { grant_type: 'refresh_token', client_id, refresh_token: a.refresh_token }
    const renewed = await oauth.token(req, refresh)
    assert.equal(await call(a, 'ride_get_week'), 401)
    await assert.rejects(oauth.token(req, refresh))
    assert.equal(await call(renewed, 'ride_get_week'), 401)
    const [{ id }] = await oauth.connections(bob)
    await oauth.revoke(alice, id)
    assert.equal((await call(b, 'ride_connection')).write, false)
    await oauth.revoke(bob, id)
    assert.equal(await call(b, 'ride_connection'), 401)
    await assert.rejects(oauth.token(req, { ...refresh, refresh_token: b.refresh_token }))
    console.log('OAuth, account isolation, preview, scope, refresh and revocation passed')
  } finally { await db.destroy() }
}
test().catch(error => { console.error(error); process.exitCode = 1 })

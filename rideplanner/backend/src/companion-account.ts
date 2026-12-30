import { Controller, Header, Post, Request, ServiceUnavailableException, UseGuards } from '@nestjs/common'
import { randomBytes } from 'node:crypto'
import type { Socket } from 'socket.io'
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard'

// Keep access tokens out of the socket handshake. The same Nest JWT guard as /auth/me
// establishes the identity. Tickets are single-use on the one relay replica.
@Controller('auth')
export class CompanionTickets {
  private pending = new Map<string, { owner: string; until: number }>()

  @Post('companion-ticket')
  @Header('Cache-Control', 'no-store')
  @UseGuards(JwtAuthGuard)
  issue(@Request() req: { user: { auth0Id: string } }) {
    const now = Date.now()
    for (const [id, value] of this.pending) if (value.until <= now) this.pending.delete(id)
    if (this.pending.size >= 2048) throw new ServiceUnavailableException()
    const ticket = randomBytes(32).toString('hex')
    this.pending.set(ticket, { owner: req.user.auth0Id, until: now + 30000 })
    return { ticket }
  }

  consume(ticket: string) {
    const grant = this.pending.get(ticket)
    this.pending.delete(ticket)
    return grant && grant.until > Date.now() ? grant.owner : null
  }
}

interface LaunchMenu {
  phase: 'choose' | 'ready'
  choices: string[]
  devices?: string
  workouts?: 'enabled' | 'needsFtp'
  cards?: { kind: 'race' | 'stage' | 'free' | 'today'; cover: string; detail: string }[]
}

export function launchMenu(input: unknown): LaunchMenu | undefined {
  if (!input || typeof input !== 'object') return
  const { phase, choices, cards, workouts, devices } = input as Partial<LaunchMenu>
  if (phase !== 'choose' && phase !== 'ready') return
  if (!Array.isArray(choices) || !choices.length || choices.length > (cards ? 100 : 64) ||
      !choices.every(label => typeof label === 'string' && label.length > 0 && label.length <= 160)) return
  if (devices !== undefined) {
    if (phase !== 'ready' || cards !== undefined || typeof devices !== 'string' || devices.length > 512) return
    return { phase, choices, devices }
  }
  if (cards === undefined) return { phase, choices }
  if (phase !== 'choose' || !Array.isArray(cards) || cards.length !== choices.length) return
  if (!cards.every(c => c && ['race', 'stage', 'free', 'today'].includes(c.kind) &&
      typeof c.cover === 'string' && /^[a-z0-9-]{1,36}$/.test(c.cover) &&
      typeof c.detail === 'string' && c.detail.length <= 100)) return
  if (workouts !== undefined && workouts !== 'enabled' && workouts !== 'needsFtp') return
  return { phase, choices, workouts, cards: cards.map(({ kind, cover, detail }) => ({ kind, cover, detail })) }
}

interface Peer {
  menu?: LaunchMenu
  socket: Socket
  host: boolean
  name: string
  partner?: Peer
}

// A connected phone follows one ride. Never silently replace another controller.
export class AccountRides {
  private accounts = new Map<string, Set<Peer>>()

  join(owner: string, socket: Socket, host: boolean, name: string, menu?: LaunchMenu) {
    const peers = this.accounts.get(owner) ?? new Set<Peer>()
    this.accounts.set(owner, peers)
    const me: Peer = { socket, host, name, menu }
    peers.add(me)
    const refresh = () => {
      const hosts = [...peers].filter((p) => p.host && !p.menu && !p.partner)
      for (const p of peers) {
        if (p.partner) continue
        if (!p.host && hosts.length === 1) {
          pair(p, hosts.pop()!)
        } else {
          const rides = !p.host ? hosts.map((h) => ({ id: h.socket.id, name: h.name })) : []
          const launchers = p.host ? [] : [...peers].filter(h => h.menu).map(h => ({
            id: h.socket.id, name: h.name, ...h.menu,
          }))
          p.socket.emit('status', { status: 'idle', rides, launchers })
        }
      }
    }
    function pair(phone: Peer, pc: Peer) {
      phone.partner = pc
      pc.partner = phone
      for (const p of [phone, pc]) p.socket.emit('status', { status: 'online' })
    }
    if (!host) {
      socket.on('launchRace', (id: unknown, index: unknown) => {
        if (me.partner || typeof index !== 'number' || !Number.isInteger(index) || index < 0) return
        const pc = [...peers].find(p => p.menu && p.socket.id === id)
        if (!pc?.menu || index >= pc.menu.choices.length) return
        pc.socket.volatile.emit('launchRace', index)
      })
      socket.on('launchWorkout', (id: unknown, index: unknown, session: unknown, mode: unknown) => {
        if (me.partner || typeof index !== 'number' || !Number.isInteger(index) || index < 0) return
        if (typeof session !== 'string' || !/^[a-zA-Z]{1,40}$/.test(session)) return
        if (mode !== 'group' && mode !== 'pacer' && mode !== 'erg') return
        const pc = [...peers].find(p => p.menu && p.socket.id === id)
        if (pc?.menu?.workouts !== 'enabled' || pc.menu.cards?.[index]?.kind !== 'free') return
        pc.socket.volatile.emit('launchWorkout', index, session, mode)
      })
      socket.on('selectRide', (id: unknown) => {
        const pc = [...peers].find((p) => p.host && !p.menu && p.socket.id === id && !p.partner)
        if (!me.partner && pc) pair(me, pc)
        refresh()
      })
    }
    socket.on('disconnect', () => {
      peers.delete(me)
      if (me.partner) {
        me.partner.partner = undefined
        me.partner = undefined
      }
      if (!peers.size) this.accounts.delete(owner)
      else refresh()
    })
    socket.on('leave', () => socket.disconnect(true))
    refresh()
    return () => me.partner?.socket
  }
}

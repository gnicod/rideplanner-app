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

interface Peer {
  socket: Socket
  host: boolean
  name: string
  partner?: Peer
}

// A connected phone follows one ride. Never silently replace another controller.
export class AccountRides {
  private accounts = new Map<string, Set<Peer>>()

  join(owner: string, socket: Socket, host: boolean, name: string) {
    const peers = this.accounts.get(owner) ?? new Set<Peer>()
    this.accounts.set(owner, peers)
    const me: Peer = { socket, host, name }
    peers.add(me)
    const refresh = () => {
      const hosts = [...peers].filter((p) => p.host && !p.partner)
      for (const p of peers) {
        if (p.partner) continue
        if (!p.host && hosts.length === 1) {
          pair(p, hosts.pop()!)
        } else {
          const rides = !p.host ? hosts.map((h) => ({ id: h.socket.id, name: h.name })) : []
          p.socket.emit('status', { status: 'idle', rides })
        }
      }
    }
    function pair(phone: Peer, pc: Peer) {
      phone.partner = pc
      pc.partner = phone
      for (const p of [phone, pc]) p.socket.emit('status', { status: 'online' })
    }
    if (!host)
      socket.on('selectRide', (id: unknown) => {
        const pc = [...peers].find((p) => p.host && p.socket.id === id && !p.partner)
        if (!me.partner && pc) pair(me, pc)
        refresh()
      })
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

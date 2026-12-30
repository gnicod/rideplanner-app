import { AccountRides, launchMenu, type CompanionTickets } from './companion-account'
import { randomBytes, randomInt } from 'node:crypto'
import type { Server as HttpServer } from 'node:http'
import { Server, type Socket } from 'socket.io'

// One backend replica. No accounts, locations, ride history or telemetry in storage.
// Pairing needs both a short-lived invitation and approval on the riding computer.
interface Room {
  host?: Socket
  phone?: Socket
  hostKey: string
  phoneKey: string
  code: string
  match?: string
  paired: boolean
  expires: number
  absentSince?: number
}

const teamOrders = new Set(['protect', 'chase', 'pace', 'sprint', 'send', 'weak', 'strong', 'work'])
const actions = new Set([
  'harder',
  'softer',
  'lookBehind',
  'lookLeft',
  'lookRight',
  'toggleHud',
  'pause',
  'lap',
  'turnLeft',
  'turnRight',
])
const key = () => randomBytes(32).toString('hex')
const digits = (n: number) =>
  randomInt(10 ** n)
    .toString()
    .padStart(n, '0')

export function attachCompanion(server: HttpServer, origins: string[], tickets?: CompanionTickets, allowCodePairing = false) {
  const accounts = new AccountRides()
  const rooms = new Set<Room>()
  const invites = new Map<string, Room>()
  const sessions = new Map<string, Room>()
  const io = new Server(server, {
    path: '/v1/companion',
    serveClient: false,
    maxHttpBufferSize: 32768,
    pingInterval: 10000,
    pingTimeout: 8000,
    connectTimeout: 8000,
    allowRequest(req, done) {
      const origin = req.headers.origin
      const local = process.env.NODE_ENV !== 'production' && origin === 'http://' + req.headers.host
      done(null, (!origin || local || origins.includes(origin)) && io.engine.clientsCount < 1024)
    },
  })

  function end(room: Room) {
    if (!rooms.delete(room)) return
    if (invites.get(room.code) === room) invites.delete(room.code)
    sessions.delete(room.hostKey)
    sessions.delete(room.phoneKey)
    for (const peer of [room.phone, room.host]) peer?.disconnect(true)
  }

  function notify(room: Room) {
    const { host, phone, paired, match, code } = room
    const status = paired ? (host && phone ? 'online' : 'waiting') : match ? 'confirm' : 'invite'
    host?.emit('status', { status, key: room.hostKey, match, code: status === 'invite' ? code : undefined })
    phone?.emit('status', { status, key: room.phoneKey, match })
  }

  const sweep = setInterval(() => {
    for (const room of rooms) {
      if (Date.now() >= room.expires || (room.absentSince && Date.now() - room.absentSince > 120000)) end(room)
    }
  }, 1000)
  sweep.unref()
  server.once('close', () => clearInterval(sweep))

  io.on('connection', (socket) => {
    const { role, code, token } = socket.handshake.auth
    const launcher = role === 'launcher'
    const host = role === 'host' || launcher
    let budget = 30
    let at = Date.now()
    socket.use((_, next) => {
      const now = Date.now()
      budget = Math.min(30, budget + (now - at) / 80) - 1
      at = now
      if (budget < 0) socket.disconnect(true)
      else next()
    })
    if (role !== 'phone' && !host) return socket.disconnect(true)
    if (socket.handshake.auth.ticket !== undefined) {
      const { ticket, name } = socket.handshake.auth
      const owner = typeof ticket === 'string' && tickets?.consume(ticket)
      if (!owner) return socket.disconnect(true)
      const menu = launcher ? launchMenu(socket.handshake.auth.menu) : undefined
      if (launcher && !menu) return socket.disconnect(true)
      const partner = accounts.join(owner, socket, host, typeof name === 'string' ? name.slice(0, 120) : 'RidePlanner', menu)
      if (!launcher) relay(socket, host, partner)
      // Reconnect through the JWT guard periodically, even on a long-lived socket.
      const renew = setTimeout(() => socket.conn.close(), 30 * 60 * 1000)
      socket.once('disconnect', () => clearTimeout(renew))
      return
    }
    if (launcher || !allowCodePairing) return socket.disconnect(true)
    let found: Room | undefined
    if (typeof token === 'string') {
      found = sessions.get(token)
      if (!found || token !== (host ? found.hostKey : found.phoneKey)) return socket.disconnect(true)
    } else if (host && rooms.size < 500) {
      let invite = digits(8)
      while (invites.has(invite)) invite = digits(8)
      found = { hostKey: key(), phoneKey: key(), code: invite, paired: false, expires: Date.now() + 120000 }
      rooms.add(found)
      sessions.set(found.hostKey, found)
      invites.set(invite, found)
    } else if (role === 'phone' && typeof code === 'string') {
      found = invites.get(code)
      if (!found?.host || found.expires <= Date.now()) return socket.disconnect(true)
      invites.delete(code)
      found.match = digits(4)
      sessions.set(found.phoneKey, found)
    }
    if (!found || found.expires <= Date.now()) return socket.disconnect(true)
    const room = found
    const side = host ? 'host' : 'phone'
    const old = room[side]
    room[side] = socket
    old?.disconnect(true)
    if (room.host && room.phone) room.absentSince = undefined
    notify(room)

    socket.on('leave', () => end(room))
    socket.on('disconnect', () => {
      if (room[side] !== socket || !rooms.has(room)) return
      room[side] = undefined
      room.absentSince ??= Date.now()
      notify(room)
    })
    if (host) {
      socket.on('approve', (match) => {
        if (room.paired || !room.phone || !room.match || room.match !== match || Date.now() >= room.expires) return
        room.paired = true
        room.match = undefined
        room.expires = Date.now() + 12 * 3600000
        notify(room)
      })
    }
    relay(socket, host, () => (room.paired && room[side] === socket ? (host ? room.phone : room.host) : undefined))
  })
  return io
}

export function relay(socket: Socket, host: boolean, peer: () => Socket | undefined) {
  if (host) {
    socket.on('radio', (cue) => {
      if (!cue || typeof cue !== 'object') return
      const { kind, key, variant, language, volume } = cue
      if (kind !== 'info' && kind !== 'urgent' && kind !== 'warn') return
      if (typeof key !== 'string' || !/^[a-zA-Z]{1,32}$/.test(key)) return
      if (!Number.isSafeInteger(variant) || variant < 0 || variant > 15) return
      if (typeof language !== 'string' || language.length > 32) return
      if (!Number.isFinite(volume) || volume <= 0 || volume > 1) return
      peer()?.emit('radio', { kind, key, variant, language, volume })
    })
    socket.on('state', (state: unknown) => {
      if (state && typeof state === 'object') peer()?.volatile.emit('state', state)
    })
    socket.on('route', (route: unknown) => {
      if (route && typeof route === 'object') peer()?.emit('route', route)
    })
  } else {
    socket.on('radioReady', (ready: unknown, stamp: unknown) => {
      if (typeof ready === 'boolean' && Number.isSafeInteger(stamp)) peer()?.emit('radioReady', ready, stamp)
    })
    socket.on('scene', (key: unknown, value: unknown, stamp: unknown) => {
      if (!Number.isSafeInteger(stamp)) return
      const choice =
        (key === 'weather' || key === 'season' || key === 'time') &&
        typeof value === 'string' &&
        /^[a-z]{1,16}$/.test(value)
      const raceMode = key === 'raceMode' && (value === 'tv' || value === 'data')
      const solar = key === 'solar' && typeof value === 'number' && value >= 0 && value <= 1425 && value % 15 === 0
      if (choice || raceMode || solar) peer()?.emit('scene', key, value, stamp)
    })
    socket.on('press', (action: unknown, stamp: unknown) => {
      if (typeof action === 'string' && actions.has(action) && Number.isSafeInteger(stamp))
        peer()?.emit('press', action, stamp)
    })
    socket.on('teamOrder', (cmd: unknown, stamp: unknown) => {
      if (typeof cmd === 'string' && teamOrders.has(cmd) && Number.isSafeInteger(stamp))
        peer()?.emit('teamOrder', cmd, stamp)
    })
    socket.on('raceErg', (cmd: unknown, stamp: unknown) => {
      if (!Number.isSafeInteger(stamp)) return
      const ok =
        cmd === 'toggle' ||
        cmd === 'up5' ||
        cmd === 'down5' ||
        (typeof cmd === 'number' && Number.isInteger(cmd) && cmd >= 0 && cmd <= 4)
      if (ok) peer()?.emit('raceErg', cmd, stamp)
    })
  }
}

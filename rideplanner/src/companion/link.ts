import { io } from 'socket.io-client'
import type { LaunchMenu, Link } from './protocol'

const storage = 'rideplanner:companion-session'
export interface Account {
  menu?: LaunchMenu
  name?: string
  getToken(): Promise<string | null>
}

async function ticketFor(account: Account) {
  const token = await account.getToken()
  if (!token) throw Error('Login required')
  const response = await fetch('/api/v1/auth/companion-ticket', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw Error('Login required')
  const data = await response.json()
  if (typeof data.ticket !== 'string') throw Error('Invalid ticket')
  return data.ticket
}

export function connect(role: 'host' | 'phone' | 'launcher', code: string, update: (link: Link) => void, account?: Account) {
  let token: string | undefined
  if (!account && role === 'phone' && !code) {
    try { token = sessionStorage.getItem(storage) ?? undefined } catch { /* Optional on reload */ }
  }
  const socket = io({
    path: '/api/v1/companion', forceNew: true,
    auth: done => {
      if (!account) return done({ role, token, code: token ? undefined : code })
      ticketFor(account).then(ticket => done({ role, ticket, name: account.name, menu: account.menu })).catch(() => {
        socket.disconnect()
        update({ status: 'authError' })
      })
    },
    reconnectionDelayMax: 4000,
  })
  socket.on('status', ({ key, ...link }: Link & { key?: string }) => {
    token = key
    if (role === 'phone' && key) {
      try { sessionStorage.setItem(storage, key) } catch { /* Still paired in memory */ }
    }
    update(link)
  })
  socket.on('connect_error', () => update({ status: 'connecting' }))
  socket.on('disconnect', reason => {
    const ended = reason === 'io server disconnect' || reason === 'io client disconnect'
    if (ended && role === 'phone' && !account) clearSession()
    update({ status: ended ? 'ended' : 'connecting' })
  })
  return socket
}

export function clearSession() {
  try { sessionStorage.removeItem(storage) } catch { /* Optional */ }
}

export function hasSession() {
  try { return Boolean(sessionStorage.getItem(storage)) } catch { return false }
}

// A missing owner denotes a legacy record. Never infer its account from the next login.
export const DEVICE = 'device:local'
export const accountsEnabled = Boolean(import.meta.env.VITE_AUTH0_DOMAIN &&
  import.meta.env.VITE_AUTH0_CLIENT_ID && import.meta.env.VITE_AUTH0_AUDIENCE &&
  import.meta.env.VITE_API_URL && import.meta.env.VITE_LOCAL_ONLY !== '1')

let owner: string | undefined
const listeners = new Set<() => void>()
export function subscribeOwner(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export function setOwner(subject?: string) {
  owner = subject || DEVICE
  for (const listener of listeners) listener()
}
export function sessionOwner() {
  return owner
}
export function currentOwner() {
  return owner ?? DEVICE
}
export function canSync(subject?: string) {
  return !!owner && owner !== DEVICE && subject === owner
}

export function guestRequest(url: URL, method: string, origin: string, api: URL, hosted: boolean) {
  if (method !== 'GET' && method !== 'HEAD') return false
  if (url.origin === api.origin && url.pathname.startsWith(api.pathname + '/')) {
    const path = url.pathname.slice(api.pathname.length)
    return hosted && /^\/(?:routes|pois)\/(?:public|shared)\/[a-f0-9-]{36}$/i.test(path)
  }
  return url.origin === origin || url.origin === new URL(import.meta.env.VITE_STYLE_URL || 'https://tiles.openfreemap.org', origin).origin ||
    url.protocol === 'blob:' || url.protocol === 'data:'
}

// Also covers modules which use fetch directly, outside ApiClient.
export function guardRequests(getToken: () => Promise<string>) {
  const original = window.fetch
  const request = original.bind(window)
  const api = new URL(import.meta.env.VITE_API_URL || 'http://localhost:3000/v1', location.origin)
  api.pathname = api.pathname.replace(/\/$/, '')
  window.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href)
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
    // Only the configured collector may receive anonymous guest POSTs.
    // Never attach an API bearer token, even with a same-origin collector.
    if (method === 'POST' && url.protocol === 'https:' && url.href === import.meta.env.VITE_UMAMI_ENDPOINT &&
      import.meta.env.VITE_LOCAL_ONLY !== '1' && init?.credentials === 'omit' && init.referrerPolicy === 'no-referrer' &&
      init.redirect === 'error') return request(input, init)
    if (owner === DEVICE && !guestRequest(url, method, location.origin, api, accountsEnabled)) {
      return Promise.reject(new Error('This feature requires a connected account'))
    }
    // Stream loaders also call fetch directly. Never forward a token to a tile provider.
    if (owner !== DEVICE && url.origin === api.origin && url.pathname.startsWith(api.pathname + '/')) {
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
      if (!headers.has('Authorization')) {
        const subject = owner
        return getToken().then(token => {
          if (!canSync(subject)) throw new Error('Account changed while authorizing request')
          headers.set('Authorization', 'Bearer ' + token)
          return request(input, { ...init, headers })
        })
      }
    }
    return request(input, init)
  }
  return () => { window.fetch = original }
}

export function scopedKey(key: string) {
  return key + ':' + encodeURIComponent(currentOwner())
}

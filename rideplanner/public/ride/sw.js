// RidePlanner Ride's service worker, scope /ride/ (the planner's own, at /, never answers /ride/).
// Save the launch page and its linked bundles on install. Load 3D worlds on demand.
// - pages under /ride/: network first, the last good copy when offline
// - /assets/* (hashed file names, never change): cache first, kept to MAX_ASSETS files
// - everything else (the API, map and terrain tiles): straight to the network
// Stamped at build time with the same version as /ride/index.html.

const VERSION = '__RIDE_BUILD__'
const SHELL = `ride-shell-${VERSION}`
const ASSETS = `ride-assets-${VERSION}`
const SHELL_URL = '/ride/index.html'
const MAX_ASSETS = 160

self.addEventListener('install', (event) => {
  // The first page load precedes registration, so the fetch handler misses these files.
  event.waitUntil((async () => {
    const res = await fetch(SHELL_URL, { cache: 'no-store', redirect: 'error' })
    if (!res.ok) throw new Error('Ride Home unavailable')
    const html = await res.clone().text()
    if (!html.includes(`data-ride-build="${VERSION}"`)) throw new Error('Ride release changed during installation')
    const bundles = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((match) => match[1])
    if (!bundles.length) throw new Error('Missing Ride bundles')
    // Pin launch bundles separately from the bounded cache of lazy assets.
    const shell = await caches.open(SHELL)
    await shell.addAll([...new Set(bundles)].map(url => new Request(url, { cache: 'reload', redirect: 'error' })))
    await shell.put(SHELL_URL, res)
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL, ASSETS])
    for (const key of await caches.keys()) {
      if (/^ride-(shell|assets)-/.test(key) && !keep.has(key)) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})

async function trim(cache) {
  const keys = await cache.keys()
  for (let i = 0; i < keys.length - MAX_ASSETS; i++) await cache.delete(keys[i])
}

async function page(request) {
  // The offline page is committed at install, only after its bundles are ready.
  // Never replace it with a navigation from a different release or a failed response.
  try {
    const res = await fetch(request, { cache: 'no-store' })
    if (res.status < 500) return res
    return (await caches.match(SHELL_URL, { cacheName: SHELL })) ?? res
  } catch (err) {
    const cached = await caches.match(SHELL_URL, { cacheName: SHELL })
    if (cached) return cached
    throw err
  }
}

async function asset(request) {
  const pinned = await caches.match(request, { cacheName: SHELL })
  if (pinned) return pinned
  const cache = await caches.open(ASSETS)
  const cached = await cache.match(request)
  if (cached) return cached
  const res = await fetch(request)
  if (res.ok && !res.headers.get('Content-Type')?.includes('text/html')) {
    await cache.put(request, res.clone())
    await trim(cache)
  }
  return res
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname === '/ride/intervals-callback' || url.pathname === '/ride/strava-callback') return
  if (request.mode === 'navigate' && url.pathname.startsWith('/ride/')) {
    event.respondWith(page(request))
    return
  }
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/ride/thumbs/')) event.respondWith(asset(request))
})

// The remote needs a live ride. Never replay a cached ride, invitation or socket request.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', event => {
  if (event.request.mode !== 'navigate' || !new URL(event.request.url).pathname.startsWith('/companion/')) return
  event.respondWith(fetch(event.request).catch(() => new Response(
    '<meta name="viewport" content="width=device-width"><title>RidePlanner Companion</title><p>Companion is offline. Reconnect and reload to return to your ride.</p>',
    { headers: { 'Content-Type': 'text/html' } }
  )))
})

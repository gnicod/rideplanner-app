// Both host-static pages can load /worlds/ assets under the production CSP.
// Public collection IDs. Keep the shared one aligned with VITE_UMAMI_RIDE_ID.
const rideSite = 'cd455483-c3a4-4e73-8a7f-8ca106297128'
const catalogue = /^\/(?:about\/)?worlds\/?$/.test(location.pathname)
const pageSite = catalogue ? '582dc998-5a18-42db-a30d-631c99db0008' : '1ef251fb-3c07-461d-a277-ec5fa71e91de'
const source = catalogue ? 'catalogue' : 'landing'

function send(name, destination) {
  try {
    if (location.hostname !== 'rideplanner.app' || navigator.doNotTrack === '1' ||
        localStorage.getItem('umami.disabled') === '1') return
    const payload = {
      website: name ? rideSite : pageSite, hostname: location.hostname,
      url: catalogue ? '/worlds' : '/', name, data: name ? { source, destination } : undefined,
    }
    void fetch('https://stats.rideplanner.app/api/send', {
      method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true, redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'event', payload }),
    }).catch(() => undefined)
  } catch {
    // Navigation must still work when storage or tracking is blocked.
  }
}

send()
send(catalogue ? 'catalogue_open' : 'landing_open')

function follow(event) {
  if (event.button > 1) return
  const link = event.target.closest('a[href]')
  if (!link) return
  const url = new URL(link.href, location.href)
  if (url.origin === location.origin && /^\/(?:about\/)?worlds\/?$/.test(url.pathname)) {
    if (!catalogue) send('catalogue_click')
    return
  }
  if (url.origin === 'https://plan.rideplanner.app' || (url.origin === location.origin && url.pathname === '/planner/')) {
    send('planner_click')
  } else if (url.origin === 'https://ride.rideplanner.app' || (url.origin === location.origin && url.pathname === '/ride/')) {
    if (url.pathname === '/companion/') return send('companion_click')
    const destination = /^#\/(route|scenic)\//.test(url.hash) ? 'world' :
      url.hash === '#/coach' ? 'coach' : url.hash === '#/races' ? 'races' :
      url.hash === '#/workouts' ? 'workouts' : 'home'
    send('ride_click', destination)
  }
}
document.addEventListener('click', follow)
document.addEventListener('auxclick', follow)
if (catalogue) {
  document.querySelector('dialog')?.addEventListener('toggle', event => {
    if (event.newState === 'open') send('world_preview')
  })
}

// Device-only, explicit migration. Never copy session data, Auth0 tokens or Bluetooth IDs.
const HOME = 'https://rideplanner.app'
const TARGETS = {
  plan: 'https://plan.rideplanner.app',
  ride: 'https://ride.rideplanner.app',
}
const SHARED = ['theme', 'dataDensity', 'i18nextLng']
const PLAN = ['mapStyle', 'routeColourMode', 'routingProfile', 'routingProvider', 'refillHotDay']
const DATABASES = [
  ['plan', 'rideplanner:teampack:v1', 'pack'],
  ['ride', 'rideplanner-indoor', 'rides', 'id'],
  ['ride', 'rideplanner-races', 'races', 'clientId'],
  ['ride', 'ride-landmark-photos', 'pictures'],
  ['ride', 'rideplanner-handoff', 'routes'],
]

function allowed(app, key) {
  if (SHARED.includes(key)) return true
  if (app === 'plan') {
    return PLAN.includes(key) || /^rideplanner:(draft:v1|mode|recon:v1|refill-food:v1|teamName:.+|splitSuggestKm|soigneurMargin|soigneurShift)$/.test(key)
  }
  return key === 'fp-ride-telemetry' || key.startsWith('rideplanner:road-replay:v1/') || /^rideplanner:(around|climb|explored|finish|free-ride-start|ghost|guest-ftp-w|indoor-difficulty|journey|open-world|passport|race-radio-voice|road-replay|sound|summits|targets|week-targets|world3d-[a-z-]+|zwift-keep-awake)(:.*)?$/.test(key)
}

function openStore(schema, create) {
  const [, name, store, keyPath] = schema
  return new Promise((resolve, reject) => {
    const req = create ? indexedDB.open(name, name === 'rideplanner-indoor' ? 2 : 1) : indexedDB.open(name)
    let absent = false
    req.onupgradeneeded = () => {
      if (!create) {
        absent = true
        req.transaction.abort()
        return
      }
      const db = req.result
      if (name === 'rideplanner-indoor' && !db.objectStoreNames.contains('devices')) {
        db.createObjectStore('devices', { keyPath: 'kind' })
      }
      const data = db.createObjectStore(store, keyPath ? { keyPath } : undefined)
      if (store === 'rides') data.createIndex('routeKey', 'routeKey')
    }
    req.onerror = () => absent ? resolve(null) : reject(req.error)
    req.onblocked = () => reject(new Error('Database busy'))
    req.onsuccess = () => resolve(req.result)
  })
}

function transaction(db, store, mode, run) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode)
    let result
    tx.oncomplete = () => resolve(result)
    tx.onabort = () => reject(tx.error)
    run(tx.objectStore(store), value => { result = value })
  })
}

// Read one record at a time so long rides and photo albums don't accumulate in memory.
async function sendStore(schema, send) {
  const db = await openStore(schema, false)
  if (!db) return
  const [, name, store] = schema
  try {
    if (!db.objectStoreNames.contains(store)) return
    let range
    while (true) {
      const row = await transaction(db, store, 'readonly', (data, done) => {
        const req = data.openCursor(range)
        req.onsuccess = () => {
          if (req.result) done({ name, key: req.result.key, value: req.result.value })
        }
      })
      if (!row) break
      await send(row)
      range = IDBKeyRange.lowerBound(row.key, true)
    }
  } finally {
    db.close()
  }
}

async function receive(app, { name, key, value }) {
  if (name === 'preferences') {
    if (typeof key !== 'string' || typeof value !== 'string' || !allowed(app, key)) throw new Error('Invalid preference')
    if (localStorage.getItem(key) !== null) return false
    localStorage.setItem(key, value)
    return true
  }
  const schema = DATABASES.find(([owner, db]) => owner === app && db === name)
  if (!schema) throw new Error('Invalid database')
  const db = await openStore(schema, true)
  try {
    return await transaction(db, schema[2], 'readwrite', (data, done) => {
      const req = data.getKey(key)
      req.onsuccess = () => {
        if (req.result !== undefined) return done(false)
        if (data.keyPath) data.add(value)
        else data.add(value, key)
        done(true)
      }
    })
  } finally {
    db.close()
  }
}

const target = Object.keys(TARGETS).find(app => TARGETS[app] === location.origin)
if (target && window !== parent && parent === top && location.pathname === '/about/start/receive.html') {
  window.addEventListener('message', event => {
    if (event.origin !== HOME || event.source !== parent || event.data !== 'copy-v1') return
    const port = event.ports[0]
    if (!port) return
    port.onmessage = async message => {
      try {
        port.postMessage(await receive(target, message.data))
      } catch {
        port.postMessage('failed')
      }
    }
    port.postMessage('ready')
  })
}

async function copyTo(app) {
  const frame = document.createElement('iframe')
  frame.hidden = true
  const origin = TARGETS[app]
  const { port1, port2 } = new MessageChannel()
  let copied = 0
  let skipped = 0
  function reply() {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Transfer timeout')), 15000)
      port1.onmessage = ({ data }) => {
        clearTimeout(timer)
        if (data === 'failed') reject(new Error('Storage unavailable'))
        else resolve(data)
      }
    })
  }
  async function send(record) {
    port1.postMessage(record)
    if (await reply()) copied++
    else skipped++
  }
  try {
    frame.onload = () => frame.contentWindow.postMessage('copy-v1', origin, [port2])
    frame.src = origin + '/about/start/receive.html'
    document.body.append(frame)
    if (await reply() !== 'ready') throw new Error('Receiver unavailable')
    for (const key of Object.keys(localStorage)) {
      if (allowed(app, key)) await send({ name: 'preferences', key, value: localStorage.getItem(key) })
    }
    for (const schema of DATABASES) {
      if (schema[0] === app) await sendStore(schema, send)
    }
    return { copied, skipped }
  } finally {
    port1.close()
    frame.remove()
  }
}

const panel = document.querySelector('#transfer')
if (panel && window === top && location.origin === HOME) {
  if (location.hash === '#transfer') panel.open = true
  const button = panel.querySelector('button')
  const status = panel.querySelector('output')
  button.hidden = false
  button.onclick = async () => {
    button.disabled = true
    try {
      status.textContent = 'Copying to Plan…'
      const plan = await copyTo('plan')
      status.textContent = 'Copying to Ride…'
      const ride = await copyTo('ride')
      status.textContent = `Copy complete. Plan received ${plan.copied} and Ride received ${ride.copied}. Existing entries skipped — ${plan.skipped + ride.skipped}.`
    } catch {
      status.textContent = 'Copy incomplete. Your originals are safe. Check browser storage permissions and free space, close other tabs and retry.'
    } finally {
      button.disabled = false
    }
  }
}

// Older planner workers turn /worlds navigations into the map.
if (navigator.serviceWorker?.controller && location.origin === HOME) {
  for (const link of document.querySelectorAll('a[href="/worlds"]')) link.href = '/about/worlds/'
}

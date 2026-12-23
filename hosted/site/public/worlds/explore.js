const find = selector => document.querySelector(selector)
const grid = find('.grid')
const modal = find('dialog')
const search = find('input')
const status = find('output')
const buttons = document.querySelectorAll('.filters button')
const reset = find('#reset')
const normal = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const ride = id => 'https://ride.rideplanner.app/ride/#/route/' + encodeURIComponent(id)
const photo = world => '/ride/thumbs/world-' + world.id + '.webp'
const total = (n, label) => n + ' ' + label + (n === 1 ? '' : 's')
let worlds = []
let region = 'All'

function element(tag, text) {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  return node
}

function profile(values) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 160 44')
  svg.setAttribute('preserveAspectRatio', 'none')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', 'M0 44 ' + values.map((v, i) => 'L' + i * 2 + ' ' + (42 - v)).join(' ') + ' L160 44')
  path.setAttribute('stroke', 'currentColor')
  path.setAttribute('stroke-width', '2')
  path.setAttribute('fill', '#cf096625')
  svg.append(path)
  return svg
}

function course(route) {
  const link = element('a')
  link.className = 'course'
  link.href = ride(route.id)
  const info = element('div')
  info.append(element('strong', route.name), element('small', route.km + ' km · ' + route.gain + ' m ascent'))
  link.append(info, profile(route.profile), element('b', 'Ride ↗'))
  return link
}

function preview() {
  const world = worlds.find(item => '#' + item.id === location.hash)
  if (!world) {
    modal.close()
    return
  }
  find('#name').textContent = world.title
  find('dialog img').src = photo(world)
  find('#place').textContent = world.name + ' · ' + world.region
  find('.free').href = ride(world.free)
  const query = normal(search.value.trim())
  const sort = find('select')
  const orders = {
    featured: (a, b) => Number(normal(b.name).includes(query)) - Number(normal(a.name).includes(query)),
    short: (a, b) => Number(a.km) - Number(b.km),
    long: (a, b) => Number(b.km) - Number(a.km),
    flat: (a, b) => a.gain - b.gain,
    climb: (a, b) => b.gain - a.gain,
  }
  find('#count').textContent = total(world.routes.length, 'route')
  function renderRoutes() {
    const routes = [...world.routes].sort(orders[sort.value])
    find('#routes').replaceChildren(...routes.map(course))
  }
  sort.value = 'featured'
  sort.onchange = renderRoutes
  renderRoutes()
  modal.showModal()
  modal.scrollTop = 0
}

function card(world) {
  const link = element('a')
  link.href = '#' + world.id
  link.setAttribute('aria-haspopup', 'dialog')
  const image = element('img')
  image.className = 'view'
  image.loading = 'lazy'
  image.alt = ''
  image.src = photo(world)
  const heading = element('h2', world.title)
  heading.className = 'title'
  const lengths = world.routes.map(r => Number(r.km))
  const range = Math.min(...lengths) + '–' + Math.max(...lengths) + ' km'
  link.append(image, heading, element('p', world.region + ' · ' + world.routes.length + ' routes · ' + range))
  return link
}

function filter() {
  const query = normal(search.value.trim())
  const visible = worlds.filter(world =>
    (region === 'All' || world.region === region) &&
    normal([world.title, world.name, world.id, ...world.routes.map(r => r.name)].join(' ')).includes(query))
  grid.replaceChildren(...visible.map(card))
  reset.hidden = visible.length > 0
  status.textContent = visible.length
    ? total(visible.length, 'world') + ' · ' + total(visible.reduce((n, w) => n + w.routes.length, 0), 'route')
    : 'No worlds match your search.'
}

function select(button) {
  for (const item of buttons) item.setAttribute('aria-pressed', String(item === button))
  region = button.textContent
  filter()
}

async function start() {
  const response = await fetch('/worlds/catalogue.json')
  if (!response.ok) throw new Error('Catalogue unavailable')
  worlds = await response.json()
  for (const button of buttons) button.onclick = () => select(button)
  search.oninput = filter
  reset.onclick = () => {
    search.value = ''
    select(buttons[0])
    search.focus()
  }
  find('.top button').onclick = () => modal.close()
  modal.onclose = () => {
    if (location.hash && worlds.some(w => '#' + w.id === location.hash)) {
      history.replaceState(null, '', location.pathname + location.search)
    }
  }
  window.addEventListener('hashchange', preview)
  filter()
  preview()
}

start().catch(() => {
  status.textContent = 'Could not load the worlds. Reload the page to try again.'
})

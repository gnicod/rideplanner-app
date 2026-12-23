// Run on a loaded V2 ride with ?w3ddev. The clip is for review only.
// Recording and per-frame probes must stay out of timed benchmarks.
import { writeFile } from 'node:fs/promises'

export async function recordRoad(page, prefix, from, to, cam = 'chase', scale = 1) {
  const { frames, video } = await page.evaluate(async ({ from, to, cam, scale }) => {
    const dev = window.__world3dDev
    const v2 = window.__worldV2Dev
    dev.play(0)
    await dev.apply({ km: from / 1000, cam, frames: 4 })
    const canvas = document.querySelector('canvas[data-world=v2]')
    const stream = canvas.captureStream(24)
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm', videoBitsPerSecond: 4500000 })
    const chunks = []
    recorder.ondataavailable = event => chunks.push(event.data)
    const stopped = new Promise(resolve => { recorder.onstop = resolve })
    const frames = []
    const start = performance.now()
    recorder.start()
    try {
      dev.play(scale, 300)
      while (v2.riderS() < to) {
        await new Promise(requestAnimationFrame)
        const ms = performance.now() - start
        if (ms > 240000) throw Error('Ride failed to reach ' + to)
        frames.push({ ms, ...v2.rideFrame(), holds: Number(canvas.dataset.loadHolds || 0) })
      }
    } finally {
      dev.play(0)
      recorder.stop()
      await stopped
      for (const track of stream.getTracks()) track.stop()
    }
    const reader = new FileReader()
    const video = await new Promise((resolve, reject) => {
      reader.onload = () => resolve(reader.result.split(',')[1])
      reader.onerror = reject
      reader.readAsDataURL(new Blob(chunks))
    })
    return { frames, video }
  }, { from, to, cam, scale })
  if (!frames.length || !video) throw Error('Empty ride capture')
  await writeFile(prefix + '.webm', Buffer.from(video, 'base64'))
  await writeFile(prefix + '.json', JSON.stringify(frames))
  const paths = [
    ['GPX', '#ed7d00', frames.map(f => f.gpx)],
    ['Matched', '#267bbc', frames.map(f => f.centre)],
    ['Rear', '#7526bc', frames.map(f => [f.rig.rear[0], f.rig.rear[2]])],
    ['Front', '#008562', frames.map(f => [f.rig.front[0], f.rig.front[2]])],
  ]
  const points = paths.flatMap(([, , pts]) => pts)
  const xs = points.map(p => p[0]), zs = points.map(p => p[1])
  const x = Math.min(...xs), z = Math.min(...zs)
  const width = Math.max(100, Math.max(...xs) - x) + 10, height = Math.max(...zs) - z + 20
  const lines = paths.map(([name, colour, pts], i) =>
    `<text x="${x + 25 * i}" y="${z - 6}" fill="${colour}" font-size="4">${name}</text>
    <polyline stroke="${colour}" stroke-width=".34" fill="none" points="${pts.join(' ')}"/>`)
  await writeFile(prefix + '.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x-5} ${z-12} ${width} ${height}">${lines.join('')}</svg>`)
  return { frames: frames.length, pitchMin: Math.min(...frames.map(f => f.pitch)), holds: frames.at(-1).holds }
}

export const viewpoints = {
  stelvio: { file: 'k-stelvio.gpx', km: 13.3, positions: [13.3, 21.7] },
  aerial: { file: 'k-stelvio.gpx', km: 13.3, positions: [13.3], view: '50,150,-230,0,10,10' },
  alpe: { file: 'check-sample.gpx', km: 9.2, positions: [9.2, 3] },
  ventoux: { file: 'ventoux-bedoin.gpx', km: 16.5, positions: [16.5, 19.2] },
}

export async function reviewRoad(page, name, dir, motion, lighting) {
  const route = viewpoints[name]
  const shots = {}
  await page.waitForFunction(() => window.__world3dDev?.ready() && window.__worldV2Dev?.rideFrame)
  await page.evaluate(() => window.__world3dDev.play(0))
  for (const km of route.positions) {
    for (const cam of route.view ? ['fixed'] : ['chase', 'drone']) {
      const id = (route.view ? 'stelvio' : name) + '-' + km + '-' + cam
      const settings = { cam: cam === 'drone' ? cam : 'chase', light: lighting, season: 'summer', q: 'full' }
      if (cam !== 'drone') settings.km = km
      await page.evaluate(opts => window.__world3dDev.apply(opts), settings)
      await page.waitForFunction(() => Number(document.querySelector('canvas[data-world=v2]').dataset.cellsLive) >= 9, null, { timeout: 120000 })
      const { image, ...detail } = await page.evaluate(async () => {
        const dev = window.__world3dDev, v2 = window.__worldV2Dev
        return {
          image: await dev.snapshot(), frame: v2.rideFrame(), stats: dev.stats(),
          road: v2.roadProbeRider(150), junctions: v2.junctionProbe(8), seams: v2.seams(),
        }
      })
      if (Math.abs(detail.frame.station - km * 1000) > 5) throw Error('Wrong station for ' + id)
      await writeFile(dir + '/' + id + '.png', Buffer.from(image.split(',')[1], 'base64'))
      shots[id] = detail
    }
  }
  if (motion && name === 'stelvio') {
    for (const [from, to] of [[13000, 13600], [21600, 21800]]) {
      for (const cam of ['chase', 'drone']) {
        const id = 'moving-' + from + '-' + cam
        shots[id] = await recordRoad(page, dir + '/' + id, from, to, cam, 3)
      }
    }
  }
  await writeFile(dir + '/' + name + '.json', JSON.stringify(shots, null, 2))
  return shots
}

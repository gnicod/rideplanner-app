// Start Vite first. Run from rideplanner with node tools/alpine/measure.mjs /tmp/alpine
import { stages } from './stages.mjs'
import { chromium } from '../../e2e/node_modules/playwright/index.mjs'
import { mkdir, writeFile } from 'node:fs/promises'
const stage = process.env.STAGE ?? 'faucille'
const out = process.argv[2] ?? '/tmp/alpine'
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args:['--enable-gpu','--ignore-gpu-blocklist','--use-angle=gl'] })
try {
  const page = await browser.newPage({ viewport: { width:1280, height:720 } })
  page.setDefaultTimeout(150000)
  page.on('pageerror', e => console.error(e.stack))
  page.on('console', m => { if (m.type() === 'error') console.error(m.text().slice(0,400)) })
  for (const variant of process.argv.slice(3).length ? process.argv.slice(3) : ['before', 'after', 'after2', 'before2']) {
    if (page.url() !== 'about:blank') await page.evaluate(name => window.start(name.startsWith('after'), name.includes('-msaa')), variant)
    else await page.goto(`${process.env.ORIGIN ?? 'http://localhost:5276'}/tools/alpine/?paused&stage=${encodeURIComponent(stage)}&${stages.get(stage) ?? 'w3dbroadcast'}=${variant.startsWith('after') ? 1 : 0}&w3dmsaa=${variant.includes('-msaa') ? 1 : 0}&m=${process.env.M ?? 165}`)
    await page.waitForFunction(() => window.ready, null, {timeout:180000})
    await page.waitForFunction(fov => Math.abs(window.world.dev().camera.fov - fov) < .1, variant.startsWith('after') ? 46 : 52)
    await page.waitForTimeout(700)
    await page.screenshot({path: `${out}/${variant}.png`})
    console.log(variant,'captured')
    const report = await page.evaluate(async n => {
      const dev = window.world.dev(), renderer = dev.renderer, gl = renderer.getContext()
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      const gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
      const frame = () => new Promise(resolve => requestAnimationFrame(() => resolve(performance.now())))
      window.world.setPaused(false)
      for (let i=0;i<30;i++) await frame()
      const samples = []
      const distance = () => dev.camera.position.distanceTo(dev.rider.position)
      let t = await frame()
      for (let i=0;i<n;i++) {
        const now = await frame()
        samples.push({ms:now-t, calls:renderer.info.render.calls, triangles:renderer.info.render.triangles, m:dev.at(), distance:distance()})
        t=now
      }
      const sorted = samples.map(s=>s.ms).sort((a,b)=>a-b)
      const mean = key => samples.reduce((sum,s)=>sum+s[key],0)/n
      return {gpu, size:[gl.drawingBufferWidth,gl.drawingBufferHeight], fps:1000/mean('ms'), mean:mean('ms'), p95:sorted[Math.ceil(n*.95)-1], calls:mean('calls'), triangles:mean('triangles'), distance:mean('distance'), samples}
    }, Number(process.env.FRAMES ?? 180))
    await page.screenshot({path: `${out}/${variant}-moving.png`})
    const {samples, ...summary} = report
    console.log(summary)
    if (samples.at(-1).m <= samples[0].m) throw new Error("Ride did not advance")
    await writeFile(`${out}/${variant}.json`, JSON.stringify(report,null,2))

  }
} finally { await browser.close() }

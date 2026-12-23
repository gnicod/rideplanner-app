// The DOM HUD: time, rings, speed, altitude, throttle and crashes top-left; the next ring's arrow and distance top-centre;
// a centre message (loading, crash, finish); the help line and the credits at the bottom. The credits are the engine's own
// data sources (WORLD_DATA_SOURCES, verbatim), the OSM and terrain lines in English. Updated a few times a second.

import { WORLD_DATA_SOURCES } from '@terrae/engine'
import { el } from './controls'
import type { GameSnapshot } from './game'

/** The data sources' two localised lines, in English (the app's strings.ts) */
const I18N: Record<string, string> = {
  'world3d.creditOsm': '© OpenStreetMap contributors',
  'world3d.creditMapzen': 'Terrain © Mapzen and others',
}
export const CREDIT_LINE = '© OpenStreetMap contributors · Terrain © Mapzen and others · OpenFreeMap · Overture Maps (ODbL) · more in Credits'

export function fmtTime(s: number): string {
  const m = Math.floor(s / 60)
  const r = s - m * 60
  return `${m}:${r < 10 ? '0' : ''}${r.toFixed(1)}`
}

export class Hud {
  private readonly stats: HTMLElement
  private readonly arrow: HTMLElement
  private readonly nextLine: HTMLElement
  private readonly msg: HTMLElement
  private readonly credits: HTMLElement
  private last = ''

  constructor(host: HTMLElement, help: string) {
    const font = 'font:600 14px/1.35 system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.7)'
    this.stats = el('div', `position:absolute;left:14px;top:12px;${font};white-space:pre;font-variant-numeric:tabular-nums;pointer-events:none`)
    this.stats.dataset.testid = 'game-hud'
    const top = el('div', `position:absolute;left:50%;top:10px;transform:translateX(-50%);text-align:center;${font};pointer-events:none`)
    this.arrow = el('div', 'font-size:30px;line-height:1;color:#ffd23a')
    this.arrow.textContent = '▲'
    this.nextLine = el('div', '')
    top.append(this.arrow, this.nextLine)
    this.msg = el('div', `position:absolute;left:50%;top:38%;transform:translate(-50%,-50%);text-align:center;${font};font-size:26px;pointer-events:none`)
    this.msg.dataset.testid = 'game-msg'
    const bottom = el('div', `position:absolute;left:0;right:0;bottom:4px;text-align:center;${font};font-size:11px;font-weight:400;opacity:.85`)
    const helpLine = el('div', 'pointer-events:none')
    helpLine.textContent = help
    const creditLine = el('div', '')
    const creditText = document.createElement('span')
    creditText.textContent = CREDIT_LINE
    const open = el('button', 'margin-left:8px;font:inherit;color:#fff;background:rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.5);border-radius:6px;padding:0 6px;cursor:pointer')
    open.textContent = 'Credits'
    creditLine.append(creditText, open)
    bottom.append(helpLine, creditLine)
    this.credits = el('div', 'position:absolute;inset:10% 10%;overflow:auto;background:rgba(10,14,22,.92);color:#eee;font:13px/1.5 system-ui;padding:18px 22px;border-radius:12px;display:none')
    this.credits.dataset.testid = 'game-credits'
    for (const g of WORLD_DATA_SOURCES) {
      const h = el('div', 'font-weight:700;margin-top:10px')
      h.textContent = g.title.replace('world3d.src', '')
      this.credits.append(h)
      for (const s of g.sources) {
        const line = el('div', '')
        line.textContent = s.i18n ? I18N[s.text] ?? '' : s.text
        if (line.textContent) this.credits.append(line)
      }
    }
    const close = el('button', 'margin-top:14px;font:inherit;padding:4px 12px;cursor:pointer')
    close.textContent = 'Close'
    this.credits.append(close)
    open.addEventListener('click', () => (this.credits.style.display = 'block'))
    close.addEventListener('click', () => (this.credits.style.display = 'none'))
    host.append(this.stats, top, this.msg, bottom, this.credits)
  }

  /** The loading line until take-off */
  loading(done: number, total: number): void {
    this.msg.textContent = total > 0 ? `Loading the world… ${done}/${total}` : 'Loading the world…'
  }

  show(s: GameSnapshot, autopilot: boolean): void {
    const stats = [
      `TIME   ${fmtTime(s.timeS)}`,
      `RINGS  ${s.ring}/${s.rings}`,
      `SPEED  ${Math.round(s.speedKmh)} km/h`,
      `ALT    ${Math.round(s.altM)} m  (${Math.round(s.aglM)} m AGL)`,
      `THR    ${Math.round(s.throttle * 100)} %`,
      `CRASH  ${s.crashes}${autopilot ? '   [autopilot]' : ''}`,
    ].join('\n')
    if (stats !== this.last) {
      this.stats.textContent = stats
      this.last = stats
    }
    const hasNext = Number.isFinite(s.nextBearing) && s.phase !== 'finished'
    this.arrow.style.visibility = hasNext ? 'visible' : 'hidden'
    this.arrow.style.transform = `rotate(${(s.nextBearing * 180) / Math.PI}deg)`
    this.nextLine.textContent = hasNext && Number.isFinite(s.nextM) ? `next ring ${(s.nextM / 1000).toFixed(2)} km` : ''
    this.msg.textContent = s.phase === 'crashed' ? 'CRASH! Back to the last ring…'
      : s.phase === 'finished' ? `FINISH  ${fmtTime(s.timeS)}  ·  ${s.crashes} crash${s.crashes === 1 ? '' : 'es'}\nR to fly again`
      : ''
    this.msg.style.whiteSpace = 'pre'
  }
}

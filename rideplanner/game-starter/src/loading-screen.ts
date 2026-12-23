// GL1: the full-screen loading screen (shared by the plane and the ski page): a title, a progress bar and one line per thing
// the world is waiting on; it fades out into the game once the loader lets it in.

import { el } from './controls'
import type { LoadStep, WorldLoader } from './loader'

export class LoadingScreen {
  private readonly root: HTMLElement
  private readonly fill: HTMLElement
  private readonly pct: HTMLElement
  private readonly list: HTMLElement
  private readonly sub: HTMLElement
  private shown = ''

  constructor(host: HTMLElement, title: string, subtitle: string, accent = '#d8246f') {
    this.root = el('div', 'position:fixed;inset:0;z-index:50;display:flex;flex-direction:column;align-items:center;justify-content:center;background:radial-gradient(ellipse at 50% 35%,#233a5c 0%,#0d1626 70%);color:#fff;font:500 14px/1.4 system-ui,sans-serif;opacity:1;transition:opacity .9s ease;pointer-events:auto')
    this.root.dataset.testid = 'game-loading'
    const h = el('div', 'font:800 30px/1.1 system-ui,sans-serif;letter-spacing:.5px;margin-bottom:6px')
    h.textContent = title
    this.sub = el('div', 'opacity:.7;margin-bottom:28px;font-size:13px')
    this.sub.textContent = subtitle
    const track = el('div', 'position:relative;width:min(70vw,420px);height:8px;border-radius:4px;background:rgba(255,255,255,.16);overflow:hidden')
    this.fill = el('div', `position:absolute;left:0;top:0;bottom:0;width:0;border-radius:4px;background:${accent};transition:width .35s ease-out`)
    track.append(this.fill)
    this.pct = el('div', 'margin-top:8px;font:700 13px system-ui;font-variant-numeric:tabular-nums;opacity:.85')
    this.list = el('div', 'margin-top:18px;min-width:min(70vw,420px);font-size:12px;opacity:.85')
    this.root.append(h, this.sub, track, this.pct, this.list)
    host.append(this.root)
    this.set(0, [])
  }

  /** The bar and the lines, 0..1 */
  set(value: number, steps: readonly LoadStep[]): void {
    const p = Math.round(Math.max(0, Math.min(1, value)) * 100)
    this.fill.style.width = `${p}%`
    this.pct.textContent = `${p}%`
    const key = steps.map((s) => (s.done ? '1' : '0')).join('')
    if (key === this.shown) return
    this.shown = key
    this.list.replaceChildren(
      ...steps.map((s) => {
        const row = el('div', `display:flex;gap:8px;padding:2px 0;opacity:${s.done ? 0.55 : 1}`)
        const mark = el('span', 'width:14px;text-align:center')
        mark.textContent = s.done ? '✓' : '…'
        const t = el('span', '')
        t.textContent = s.label
        row.append(mark, t)
        return row
      }),
    )
  }

  /** Per frame: follow the loader */
  follow(l: WorldLoader): void {
    this.set(l.value, l.steps())
  }

  /** Fade into the game, then leave the DOM */
  hide(): void {
    if (this.root.style.opacity === '0') return
    this.root.style.opacity = '0'
    this.root.style.pointerEvents = 'none'
    setTimeout(() => this.root.remove(), 1000)
  }

  get visible(): boolean {
    return this.root.isConnected && this.root.style.opacity !== '0'
  }
}

import * as THREE from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { lightForSpec, PostPipeline } from '@terrae/engine/scene'
import { rideCounter, RidePresentation } from './ride-presentation'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function harness() {
  let target: THREE.WebGLRenderTarget | null = null
  const flush = vi.fn()
  const passes: (THREE.WebGLRenderTarget | null)[] = []
  const render = vi.fn(() => { passes.push(target) })
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget: (next: THREE.WebGLRenderTarget | null) => { target = next },
    getContext: () => ({ flush }),
    capabilities: { maxSamples: 4 },
    domElement: { width: 1920, height: 1080 },
    outputColorSpace: THREE.SRGBColorSpace,
    render,
  } as unknown as THREE.WebGLRenderer
  const post = new PostPipeline(renderer, lightForSpec('midday'), 'full')
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera()
  const draw = () => post.render(scene, camera, new THREE.Vector3(0, 1, 0), 0, 1 / 30)
  return { renderer, render, passes, flush, draw, screen: new RidePresentation(renderer) }
}

it('submits the same full post chain with only the final canvas pass deferred', () => {
  const { renderer, render, passes, flush, draw, screen } = harness()
  draw()
  const normal = passes.splice(0)
  expect(normal.at(-1)).toBeNull()
  screen.prepare(draw)
  expect(passes).toEqual(normal.slice(0, -1))
  expect(screen.waiting).toBe(true)
  expect(renderer.render).toBe(render)
  expect(flush).toHaveBeenCalledOnce()
  expect(screen.present()).toBe(true)
  expect(screen.present()).toBe(false)
  expect(passes).toEqual(normal)
  screen.prepare(draw)
  screen.reset()
  expect(screen.present()).toBe(false)
  expect(passes.filter((p) => p === null)).toHaveLength(1)
})

it('restores rendering on an error and does not hold a direct draw', () => {
  const { screen, renderer, render } = harness()
  expect(() => screen.prepare(() => { throw Error('lost') })).toThrow('lost')
  expect(renderer.render).toBe(render)
  screen.prepare(() => renderer.render(new THREE.Scene(), new THREE.OrthographicCamera()))
  expect(render).toHaveBeenCalledOnce()
  expect(screen.waiting).toBe(false)
})

it('uses only spare refreshes and cancels late or invalidated preparation', () => {
  vi.useFakeTimers()
  vi.stubGlobal('window', globalThis)
  const { screen } = harness()
  const draw = vi.fn()
  screen.schedule(10, 43, draw, 0)
  vi.advanceTimersByTime(35)
  expect(draw).not.toHaveBeenCalled()
  screen.skipped(50)
  screen.schedule(65, 98, draw, 40)
  screen.schedule(65, 98, draw, 40)
  vi.advanceTimersByTime(16)
  expect(draw).toHaveBeenCalledOnce()
  screen.schedule(100, 133, draw, 75)
  expect(screen.present()).toBe(false)
  screen.schedule(135, 168, draw, 110)
  screen.reset()
  vi.advanceTimersByTime(45)
  expect(draw).toHaveBeenCalledOnce()
})

it.each([
  // Last scene start, work, time to presentation, expected timer delay.
  [80, 8, 100 / 3, 40 / 3 + .75],
  [80, 17, 100 / 3, 40 / 3 + .75],
  [79, 20, 100 / 3, 12],
  [77, 22, 100 / 3, 10],
  [24, 75, 100 / 3, 5],
  [80, 8, 20, 10.75],
  [88, 8, 100 / 3, 15],
  [64, 8, 20, 5],
] as const)('schedules from %i ms after %i ms of work with %i ms to the deadline', (start, work, left, expected) => {
  vi.useFakeTimers()
  vi.stubGlobal('window', globalThis)
  const { screen } = harness()
  const draw = vi.fn()
  const timer = vi.spyOn(window, 'setTimeout')
  try {
    screen.skipped(83)
    screen.schedule(100, 100 + left, draw, start, work)
    expect(timer.mock.calls[0][1]).toBeCloseTo(expected)
    vi.advanceTimersByTime(Math.floor(expected) - 1)
    expect(draw).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(draw).toHaveBeenCalledOnce()
  } finally {
    timer.mockRestore()
  }
})

it('absorbs irregular presentation times without moving the next planned step by the same amount', () => {
  vi.useFakeTimers()
  vi.stubGlobal('window', globalThis)
  const { screen } = harness()
  const timer = vi.spyOn(window, 'setTimeout')
  try {
    const next = (now: number) => {
      screen.skipped(now - 16)
      screen.schedule(now, 140, () => {}, 80, 9)
      const delay = timer.mock.calls.at(-1)![1]!
      screen.reset()
      return now + delay
    }
    // Both callbacks have time to make the same simulation slot.
    expect(next(101)).toBeCloseTo(next(110))
  } finally {
    timer.mockRestore()
  }
})

it('counts submissions only when the benchmark asks and preserves the timing observer', () => {
  const canvas = { dataset: {} } as HTMLCanvasElement
  const report = vi.fn()
  expect(rideCounter(canvas, false)).toBeUndefined()
  expect(rideCounter(canvas, false, report)).toBe(report)
  expect(canvas.dataset.rideFrame).toBeUndefined()
  const submit = rideCounter(canvas, true, report)!
  expect(canvas.dataset.rideFrame).toBe('0')
  submit(28, 12)
  expect(canvas.dataset.rideFrame).toBe('1')
  submit(62, 47)
  expect(canvas.dataset.rideFrame).toBe('2')
  expect(report.mock.calls).toEqual([[28, 12], [62, 47]])
})

function queuedRide() {
  const { screen, draw, passes, renderer, flush } = harness()
  const gl = {
    flush,
    SYNC_GPU_COMMANDS_COMPLETE: 1,
    ALREADY_SIGNALED: 2,
    CONDITION_SATISFIED: 3,
    TIMEOUT_EXPIRED: 4,
    WAIT_FAILED: 5,
    fenceSync: vi.fn((): WebGLSync | null => ({})),
    clientWaitSync: vi.fn(() => 4),
    deleteSync: vi.fn(),
  }
  renderer.getContext = () => gl as unknown as WebGL2RenderingContext
  const queue = () => {
    for (let i = 0; i < 5; i++) {
      screen.prepare(draw)
      expect(screen.backlogged(30 * i)).toBe(false)
      expect(screen.present()).toBe(true)
    }
    screen.prepare(draw)
  }
  return { screen, draw, passes, gl, queue }
}

it.each([2, 3])('submits the prepared image before checking space for the next scene, status %i', status => {
  const { screen, draw, passes, gl, queue } = queuedRide()
  queue()
  expect(screen.backlogged(100)).toBe(false)
  expect(gl.clientWaitSync).not.toHaveBeenCalled()
  const oldest = gl.fenceSync.mock.results[0].value
  expect(gl.fenceSync.mock.invocationCallOrder[0]).toBeLessThan(gl.flush.mock.invocationCallOrder[0])
  expect(screen.waiting).toBe(true)
  expect(passes.filter(target => !target)).toHaveLength(5)
  expect(screen.present()).toBe(true)
  expect(screen.present()).toBe(false)
  expect(passes.filter(target => !target)).toHaveLength(6)
  expect(screen.backlogged(117)).toBe(true)
  expect(gl.clientWaitSync).toHaveBeenLastCalledWith(oldest, 0, 0)
  expect(gl.deleteSync).not.toHaveBeenCalled()
  gl.clientWaitSync.mockReturnValueOnce(status)
  expect(screen.backlogged(134)).toBe(false)
  expect(gl.deleteSync).toHaveBeenCalledWith(oldest)
  screen.prepare(draw)
  expect(screen.present()).toBe(true)
  expect(screen.backlogged(160)).toBe(true)
  expect(gl.clientWaitSync).toHaveBeenLastCalledWith(gl.fenceSync.mock.results[1].value, 0, 0)
  screen.reset()
  expect(gl.deleteSync).toHaveBeenCalledTimes(7)
  expect(screen.backlogged(170)).toBe(false)
})

it.each(['spare', 'deadline', 'reset'])('tries a delayed preparation only once before %s', outcome => {
  vi.useFakeTimers()
  vi.stubGlobal('window', globalThis)
  const { screen, draw, gl, queue } = queuedRide()
  queue()
  expect(screen.present()).toBe(true)
  const prepare = vi.fn(() => screen.prepare(draw))
  screen.skipped(0)
  screen.schedule(16, 49, prepare, 0)
  vi.advanceTimersByTime(16)
  expect(gl.clientWaitSync).toHaveBeenCalledOnce()
  screen.skipped(32, screen.backlogged(32))
  screen.schedule(32, 65, prepare, 16)
  expect(prepare).not.toHaveBeenCalled()
  if (outcome === 'reset') screen.reset()
  gl.clientWaitSync.mockReturnValue(gl.CONDITION_SATISFIED)
  expect(screen.backlogged(48)).toBe(false)
  if (outcome === 'deadline') {
    screen.prepare(draw)
    expect(screen.present()).toBe(true)
  }
  screen.skipped(48)
  screen.skipped(64)
  vi.advanceTimersByTime(100)
  expect(prepare).toHaveBeenCalledTimes(outcome === 'spare' ? 1 : 0)
  expect(screen.present()).toBe(outcome === 'spare')
  expect(screen.present()).toBe(false)
  screen.reset()
})

it('lets the ride continue behind a slow startup fence and resumes tracking on completion', () => {
  const { screen, draw, gl, queue } = queuedRide()
  queue()
  expect(screen.present()).toBe(true)
  expect(screen.backlogged(0)).toBe(true)
  expect(screen.backlogged(80)).toBe(true)
  const oldest = gl.fenceSync.mock.results[0].value
  for (const now of [84, 125, 220, 340, 475, 710]) {
    expect(screen.backlogged(now)).toBe(false)
    screen.prepare(draw)
    expect(screen.present()).toBe(true)
  }
  expect(gl.fenceSync).toHaveBeenCalledTimes(6)
  expect(gl.deleteSync).not.toHaveBeenCalled()
  gl.clientWaitSync.mockReturnValueOnce(gl.ALREADY_SIGNALED)
  expect(screen.backlogged(750)).toBe(false)
  expect(gl.clientWaitSync).toHaveBeenLastCalledWith(oldest, 0, 0)
  expect(gl.deleteSync).toHaveBeenCalledWith(oldest)
  screen.prepare(draw)
  expect(screen.present()).toBe(true)
  expect(gl.fenceSync).toHaveBeenCalledTimes(7)
  expect(screen.backlogged(787)).toBe(true)
  screen.reset()
})

it.each(['failed', 'missing'])('falls back to normal presentation on a %s fence', fault => {
  const { screen, draw, gl, queue } = queuedRide()
  if (fault === 'missing') gl.fenceSync.mockReturnValueOnce(null)
  queue()
  if (fault === 'failed') gl.clientWaitSync.mockReturnValueOnce(gl.WAIT_FAILED)
  expect(screen.present()).toBe(true)
  expect(screen.backlogged(450)).toBe(false)
  expect(gl.deleteSync).toHaveBeenCalledTimes(fault === 'missing' ? 0 : 6)
  gl.fenceSync.mockClear()
  screen.prepare(draw)
  expect(gl.fenceSync).not.toHaveBeenCalled()
  expect(screen.present()).toBe(true)
  screen.reset()
  screen.prepare(draw)
  expect(gl.fenceSync).toHaveBeenCalledOnce()
  screen.reset()
})

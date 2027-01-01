import { expect, it } from 'vitest'
import { packageThrottles, verifyFullscreen, drawGaps, displayedIntervals, frameDistance, auditElevations, evaluateRide, summarize } from './metrics.mjs'

const ride = { ...summarize(Array(40).fill(25)), sizes: ['1280x720'] }

it('includes the last long frame in the average and reports stalls separately', () => {
  const intervals = [...Array(18).fill(25), 100, 150]
  expect(summarize(intervals)).toEqual({ frames: 20, fps: 28.6, p95: 100, max: 150, stalls: 1 })
  expect(() => summarize([])).toThrow()
  expect(() => summarize([NaN])).toThrow()
})

it('rejects slow frames and changed resolution even with a good average', () => {
  expect(evaluateRide(ride)).toEqual([])
  expect(evaluateRide({ ...ride, p95: 40, stalls: 2, sizes: ['1280x720', '960x540'] })).toHaveLength(3)
})

it('reports stream and geometry defects independently of the baseline', () => {
  expect(evaluateRide({ ...ride, cold: 1, roadBad: 2, diagnostics: { bad: 3 } })).toHaveLength(3)
  expect(evaluateRide({ ...ride, cellsLive: '9', clearance: 2 })).toHaveLength(2)
  expect(evaluateRide({ ...ride, fps: 35, p95: 30 }, ride)).toHaveLength(2)
})

it('locates both uphill and downhill steps and ignores gaps and rounding on steep roads', () => {
  const point = (s, y, drawn = 1) => ({ s, y, onRoad: 1, drawn })
  const elevation = auditElevations([point(1, 0), point(2, .28), point(3, 10, 0),
    point(4, 3), point(5, 3.5), point(6, 2.7), point(6, 2.7)])
  expect(elevation).toEqual({ checked: 3, bad: 2, worst: { from: 5, to: 6, dy: -.8, grade: -80 } })
  expect(evaluateRide({ ...ride, diagnostics: { elevation } })).toContain('abrupt road elevation')
  expect(evaluateRide({ ...ride, diagnostics: { elevation: auditElevations([]) } })).toContain('no mapped elevation samples')
})

it('separates large colour changes and blank frames from small changes', () => {
  expect(frameDistance([10, 20], [12, 19])).toBe(1.5)
  expect(evaluateRide({ ...ride, signature: [20, 20], frameDelta: 23 })).toHaveLength(2)
  expect(() => frameDistance([], [1])).toThrow()
})

it('requires a nonempty surface sample and reports buried road sections', () => {
  const sample = (points, above) => evaluateRide({ ...ride, cellsLive: 9, diagnostics: { surface: { points, above } } })
  expect(sample(0, 0)).toContain('no road surface checks')
  expect(sample(10, 0)).toEqual([])
  expect(sample(10, 1)).toContain('terrain conflicts around rider')
})

it('distinguishes background shader links from blocking shader queries', () => {
  const shaders = { links: 1, slow: [] }
  expect(evaluateRide({ ...ride, shaders })).toEqual([])
  shaders.slow.push({ method: 'getProgramInfoLog', atMs: 23109, ms: 28.4 })
  expect(evaluateRide({ ...ride, shaders })).toEqual(['blocking shader calls over 8 ms'])
})

it('measures complete displayed frames inside the ride window across unordered trace batches', () => {
  const frame = (ts, ph = 'X', pid = 22) => ({ name: 'Display::FrameDisplayed', ts, ph, pid })
  const window = [{ name: 'ride-sample-start', ts: 50000 }, { name: 'ride-sample-end', ts: 155000 }]
  const events = [frame(92000), frame(20000), frame(60000), frame(92000, 'B'), frame(93000, 'E'),
    frame(152500), frame(170000), ...window]
  expect(displayedIntervals(events)).toEqual([32, 60.5])
  expect(() => displayedIntervals(events.slice(1, -1))).toThrow(/ride-sample-end/)
  expect(() => displayedIntervals([...window, ...events])).toThrow(/ride-sample-start/)
  expect(() => displayedIntervals([...window, frame(62000)])).toThrow(/display events/)
  expect(() => displayedIntervals([...events, frame(81000, 'X', 23)])).toThrow(/display events/)
})

it('separates a missed callback from a long draw without counting deliberate waits twice', () => {
  const starts = [400, 460, 472, 533]
  const submits = [405, 466, 518, 575]
  expect(drawGaps(starts, submits)).toEqual({
    work: [5, 6, 46, 42],
    wait: [55, 6, 15],
    skipped: [0, 0, 0],
    firstRefresh: [55, 6, 15],
    lastSkipped: [null, null, null],
    slow: [
      { index: 1, at: 60, gap: 61, wait: 55, work: 6 },
      { index: 2, at: 72, gap: 52, wait: 6, work: 46 },
      { index: 3, at: 133, gap: 57, wait: 15, work: 42 },
    ],
  })
  expect(drawGaps([4, 54], [7, 57]).slow).toEqual([])
  expect(drawGaps([0], [8])).toEqual({ work: [8], wait: [], slow: [], skipped: [], firstRefresh: [], lastSkipped: [] })
  expect(() => drawGaps([4], [])).toThrow(/Unpaired/)
  expect(() => drawGaps([4, 8], [12, 14])).toThrow(/Overlapping/)
  expect(() => drawGaps([4], [NaN])).toThrow(/duration/)
})

it('times the first available callback separately from deliberate skips between draws', () => {
  const starts = [10, 43, 102, 160]
  const submits = [17, 51, 112, 165]
  const trace = drawGaps(starts, submits, [1, 25, 52, 79, 181])
  expect(trace.wait).toEqual([26, 51, 48])
  expect(trace.skipped).toEqual([1, 2, 0])
  expect(trace.firstRefresh).toEqual([8, 1, 48])
  expect(trace.lastSkipped).toEqual([8, 28, null])
  expect(drawGaps([1, 34], [9, 42], [9]).lastSkipped).toEqual([0])
  expect(trace.slow.map(({ index }) => trace.skipped[index - 1])).toEqual([2, 0])
  expect(() => drawGaps(starts, submits, [42, 18])).toThrow(/order/)
  expect(() => drawGaps(starts, submits, [NaN])).toThrow(/order/)
  expect(() => drawGaps(starts, submits, [14])).toThrow(/inside a draw/)
})

it('rejects a tiled, scaled or interrupted fullscreen run even with a full scene buffer', () => {
  const viewport = { width: 1920, height: 1080 }
  const state = { ...viewport, screenWidth: 1920, screenHeight: 1080, dpr: 1, scale: 1,
    changed: false, visible: true, fullscreen: true }
  const full = ['1920x1080'], switched = [...full, '1408x792']
  expect(() => verifyFullscreen(state, viewport, full, full)).not.toThrow()
  for (const patch of [
    { width: 948, height: 1025 }, { screenWidth: 2560 }, { screenHeight: 1200 }, { dpr: 2 },
    { scale: 0.75 }, { changed: true }, { visible: false }, { fullscreen: false },
  ]) expect(() => verifyFullscreen({ ...state, ...patch }, viewport, full, full)).toThrow(/fullscreen/)
  expect(() => verifyFullscreen(state, viewport, switched, full)).toThrow(/fullscreen/)
  expect(() => verifyFullscreen(state, viewport, full, switched)).toThrow(/fullscreen/)
})

it('bounds CPU package throttle changes strictly within the timed ride', () => {
  const events = [{ name: 'ride-sample-end', ts: 5000 }, { name: 'ride-sample-start', ts: 2000 }]
  const read = (begin, count) => ({ begin, end: begin + 100, count })
  const sample = [read(0, 0), read(1400, 7), read(1950, 8), read(2100, 9), read(3900, 11),
    read(4960, 12), read(5400, 13), read(6900, 46)]
  expect(packageThrottles(events, sample)).toEqual({ minimum: 2, maximum: 6, insideMs: 1.7, outsideMs: 4.1 })
  const flat = sample.map(x => ({ ...x, count: x.begin < 6000 ? 2 : 25 }))
  expect(packageThrottles(events, flat)).toMatchObject({ minimum: 0, maximum: 0 })
  expect(() => packageThrottles(events, sample.slice(2))).toThrow(/coverage/)
  expect(() => packageThrottles(events, sample.slice(0, 6))).toThrow(/coverage/)
  expect(() => packageThrottles(events, sample.filter(x => x.begin !== 2100))).toThrow(/coverage/)
  expect(() => packageThrottles(events, [...sample, read(7800, 2)])).toThrow(/Invalid/)
  expect(() => packageThrottles(events, [...sample, read(7800, NaN)])).toThrow(/Invalid/)
  expect(() => packageThrottles(events, [...sample, read(6800, 47)])).toThrow(/Invalid/)
})

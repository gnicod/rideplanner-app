// Sample callback arrival time. A long frame must count towards both the
// denominator and the tail, even when it runs past the requested endpoint.
export function summarize(intervals) {
  if (!intervals.length || intervals.some(ms => !Number.isFinite(ms) || ms < 0)) throw new Error('Invalid frame intervals')
  const ordered = [...intervals].sort((a, b) => a - b)
  const ms = ordered.reduce((total, dt) => total + dt, 0)
  if (!ms) throw new Error('Empty frame window')
  const tenth = x => Math.round(x * 10) / 10
  return {
    frames: intervals.length,
    fps: tenth(intervals.length * 1000 / ms),
    p95: tenth(ordered[Math.ceil(ordered.length * 0.95) - 1]),
    max: tenth(ordered.at(-1)),
    stalls: ordered.filter(dt => dt > 100).length,
  }
}

// Measure the surface the tyres actually follow, including junction shelves.
// Skip unmapped intervals and allow for the diagnostic's 10 cm station and
// 1 cm height rounding. Retain the worst segment for a reproducible report.
export function auditElevations(samples) {
  let checked = 0, bad = 0, worst = null
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i]
    if (!(a.drawn && b.drawn && a.onRoad && b.onRoad)) continue
    const ds = b.s - a.s, dy = b.y - a.y
    if (!(ds > 0) || !Number.isFinite(dy)) continue
    checked++
    if (Math.abs(dy) <= Math.max(.18, .25 * (ds + .1) + .01)) continue
    bad++
    const grade = Math.round(dy / ds * 1000) / 10
    if (!worst || Math.abs(grade) > Math.abs(worst.grade)) {
      worst = { from: a.s, to: b.s, dy: +dy.toFixed(2), grade }
    }
  }
  return { checked, bad, worst }
}

export function frameDistance(a, b) {
  if (!a.length || a.length !== b.length) throw new Error('Incompatible frame signatures')
  return Math.round(10 * a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length) / 10
}

export function evaluateRide(row, reference) {
  const issues = []
  if (row.frameDelta > 18) issues.push('large visual change, review frame')
  if (row.signature && Math.max(...row.signature) - Math.min(...row.signature) < 12) issues.push('flat frame')
  if (row.fps < 30) issues.push('below 30 fps')
  if (row.p95 > 33.3) issues.push('p95 exceeds 33.3 ms')
  if (row.stalls) issues.push('frames over 100 ms')
  if (row.shaders?.slow.length) issues.push('blocking shader calls over 8 ms')
  if (row.sizes.length !== 1 || row.sizes[0] !== '1280x720') issues.push('not fixed 720p')
  if (row.holds || row.cold) issues.push('route unavailable while riding')
  const surface = row.diagnostics?.surface
  if (surface?.rendered && (surface.rendered.above || surface.rendered.floating || surface.rendered.holes)) issues.push('drawn terrain conflicts')
  if (surface && (surface.above || surface.floating || surface.holes)) issues.push('terrain conflicts around rider')
  if (row.cellsLive && !row.roadProbes && !surface?.points) issues.push('no road surface checks')
  if (row.clearance) issues.push('clearance sweep intercepted scenery')
  if (row.buildingsBad) issues.push('building elevation or missing geometry')
  if (row.roadBad) issues.push('road alignment check failed')
  if (row.diagnostics?.bad > 0) issues.push('junction defects')
  const elevation = row.diagnostics?.elevation
  if (elevation && !elevation.checked) issues.push('no mapped elevation samples')
  if (elevation?.bad) issues.push('abrupt road elevation')
  if (reference) {
    if (row.fps < reference.fps * 0.9) issues.push('fps dropped over 10%')
    if (row.p95 > reference.p95 * 1.15) issues.push('p95 rose over 15%')
    if (row.stalls > reference.stalls) issues.push('more frames over 100 ms')
  }
  return issues
}

// DevTools timestamps are in microseconds. Batches can arrive out of order.
// Discard partial intervals at either end of the marked sample.
function sampleWindow(events) {
  const mark = name => {
    const matches = events.filter(e => e.name === name)
    if (matches.length !== 1) throw Error('Expected one ' + name + ' mark in the display trace')
    return matches[0].ts
  }
  const start = mark('ride-sample-start')
  const end = mark('ride-sample-end')
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) throw Error('Invalid ride window')
  return { start, end }
}

// Both the Chrome trace and the Linux sampler use monotonic microseconds.
// A read crossing a mark cannot establish on which side the counter rose.
// Bound the change using the inner and outer pairs of complete reads.
export function packageThrottles(events, readings) {
  const { start, end } = sampleWindow(events)
  let previous, before, after, first, last
  for (const r of readings) {
    if (!Number.isSafeInteger(r.count) || r.count < 0 ||
        !Number.isFinite(r.begin) || !Number.isFinite(r.end) || r.end < r.begin ||
        (previous && (previous.end > r.begin || previous.count > r.count)))
      throw Error('Invalid package throttle sample')
    if (r.end <= start) before = r
    else if (r.begin >= end) after ??= r
    else if (r.begin >= start && r.end <= end) {
      first ??= r
      last = r
    }
    previous = r
  }
  if (!before || !after || !first || first === last) throw Error('Insufficient coverage of the ride window')
  return {
    minimum: last.count - first.count, maximum: after.count - before.count,
    insideMs: (last.begin - first.end) / 1000, outsideMs: (after.end - before.begin) / 1000,
  }
}

export function displayedIntervals(events) {
  const { start, end } = sampleWindow(events)
  const displayed = events.filter(e => e.name === 'Display::FrameDisplayed' &&
    ['X', 'B', 'I', 'i', 'b', 'R'].includes(e.ph) && e.ts >= start && e.ts <= end)
  const times = [...new Set(displayed.map(e => e.ts))].sort((a, b) => a - b)
  if (times.length < 2 || new Set(displayed.map(e => e.pid)).size !== 1)
    throw Error('Missing or ambiguous display events in the ride sample')
  return times.slice(1).map((t, i) => (t - times[i]) / 1000)
}

// Each gap between submissions is the wait after the last submission plus
// the work in this draw. Use the original timestamps. Subtracting separate
// percentiles would combine unrelated frames. GPU execution can continue
// after submission, so measure actual presentation independently.
export function drawGaps(starts, submits, skippedAt = []) {
  if (starts.length !== submits.length) throw Error('Unpaired draw samples')
  const work = [], wait = [], slow = [], skipped = [], firstRefresh = [], lastSkipped = []
  // The trace can begin or end with a partial interval. Count only
  // callbacks between paired draws, in their original wall-clock order.
  for (let i = 0; i < skippedAt.length; i++) {
    if (!Number.isFinite(skippedAt[i]) || (i > 0 && skippedAt[i] < skippedAt[i - 1])) throw Error('Invalid refresh order')
  }
  let cursor = 0
  while (cursor < skippedAt.length && skippedAt[cursor] < starts[0]) cursor++
  for (let i = 0; i < starts.length; i++) {
    const ms = submits[i] - starts[i]
    if (!Number.isFinite(ms) || ms < 0) throw Error('Invalid draw duration')
    work.push(ms)
    if (!i) continue
    const idle = starts[i] - submits[i - 1]
    if (!Number.isFinite(idle) || idle < 0) throw Error('Overlapping draws')
    const first = cursor
    while (cursor < skippedAt.length && skippedAt[cursor] < starts[i]) cursor++
    if (first < cursor && skippedAt[first] < submits[i - 1]) throw Error('Refresh inside a draw')
    skipped.push(cursor - first)
    firstRefresh.push(first === cursor ? idle : skippedAt[first] - submits[i - 1])
    // If more than one refresh was declined, the first can be too
    // early for the limiter while the last is close to its deadline.
    lastSkipped.push(first === cursor ? null : skippedAt[cursor - 1] - submits[i - 1])
    wait.push(idle)
    const gap = submits[i] - submits[i - 1]
    if (gap > 50) slow.push({ index: i, at: starts[i] - starts[0], gap, wait: idle, work: ms })
  }
  return { work, wait, slow, skipped, firstRefresh, lastSkipped }
}

// The scene and output can both be 1080p while the window manager has
// assigned a smaller tile. A fullscreen run must present one to one.
export function verifyFullscreen(view, viewport, scene, output) {
  const { width, height } = viewport
  const expected = width + 'x' + height
  if (view.changed || !view.visible || !view.fullscreen || view.dpr !== 1 || view.scale !== 1 ||
      view.width !== width || view.height !== height || view.screenWidth !== width || view.screenHeight !== height ||
      [scene, output].some(sizes => sizes.length !== 1 || sizes[0] !== expected))
    throw Error('Invalid fullscreen sample for ' + expected + ' ' + JSON.stringify({ view, scene, output }))
}

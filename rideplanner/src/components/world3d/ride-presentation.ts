import * as THREE from 'three'

// The presenter holds one colour target, but a busy driver can still
// accumulate many frames of GPU commands behind that single target.
const maxInFlight = 6

// Prepare one scene between two scheduled presentations. Leave the last
// full-screen pass for the next accepted animation callback. The colour
// target already belongs to the post chain, so there is no copy, readback
// or extra buffer. A late timer must never draw over an unpresented frame.
export class RidePresentation {
  private timer?: number
  private retry?: () => void
  private pending?: { pass: THREE.Object3D; lens: THREE.Camera }
  private refresh = -Infinity
  private readonly fences: WebGLSync[] = []
  private context?: WebGL2RenderingContext
  private blockedSince?: number
  private trackGPU = true

  private readonly renderer: THREE.WebGLRenderer

  constructor(renderer: THREE.WebGLRenderer) { this.renderer = renderer }

  skipped(now: number, queued = false) {
    this.refresh = now
    // A scheduled draw may have found every slot busy. Reuse this
    // spare refresh when a slot opens. The next accepted callback
    // cancels the retry and draws synchronously if necessary.
    if (!queued && this.retry) {
      const prepare = this.retry
      this.retry = undefined
      prepare()
    }
  }

  schedule(now: number, deadline: number, prepare: () => void, lastStart: number, lastWorkMs = 0) {
    // At 30 Hz (or slower) every refresh is needed. Leave those rides
    // synchronous. After a stall, wait for a spare refresh to return.
    if (now - this.refresh > 250 || this.timer !== undefined || this.retry || this.pending) return
    // A delayed refresh shouldn't also shift the next simulation step.
    // Follow the last actual start, correcting a quarter of the drift
    // towards the 30 Hz presenter's clock on each frame. Keep the same
    // extra headroom after a slow draw and never queue a second frame.
    const nextStep = lastStart + 1000 / 30
    const target = nextStep + (deadline - 17 - nextStep) * .25
    const reserve = Math.min(22, Math.max(17, lastWorkMs))
    // Give the browser a short turn after presenting. With a one-ms
    // timer a string of late frames can keep preparation pressed right
    // up against the prior presentation, increasing input latency.
    const delay = Math.max(5, Math.min(32 - reserve, target - now))
    this.timer = window.setTimeout(() => {
      this.timer = undefined
      if (this.backlogged(performance.now())) this.retry = prepare
      else prepare()
    }, delay)
  }

  private cancelTimer() {
    this.retry = undefined
    if (this.timer !== undefined) window.clearTimeout(this.timer)
    this.timer = undefined
  }

  reset() {
    this.cancelTimer()
    this.pending = undefined
    this.refresh = -Infinity
    this.clearFences()
    this.trackGPU = true
  }

  private clearFences() {
    for (const fence of this.fences) this.context?.deleteSync(fence)
    this.fences.length = 0
    this.context = undefined
    this.blockedSince = undefined
  }

  private stopTracking() {
    this.clearFences()
    this.trackGPU = false
  }

  private flushScene() {
    const gl = this.renderer.getContext()
    if (this.trackGPU && 'fenceSync' in gl && this.fences.length < maxInFlight) {
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
      if (fence) {
        this.context = gl
        this.fences.push(fence)
      } else this.stopTracking()
    }
    gl.flush()
  }

  // Check before starting another scene. The pending scene already
  // has a fence, so submitting its final pass needs no additional slot.
  // Check only the oldest full-scene fence and never wait on the CPU.
  // During loading, even a healthy fence can take hundreds of ms.
  // After five 60 Hz refreshes, let the ride continue and keep polling
  // that same marker. No more fences are allocated until it completes.
  backlogged(now: number) {
    const gl = this.context
    if (this.pending || !gl || this.fences.length < maxInFlight) return false
    const status = gl.clientWaitSync(this.fences[0], 0, 0)
    if (status === gl.TIMEOUT_EXPIRED) {
      this.blockedSince ??= now
      return now - this.blockedSince < 1000 / 12
    }
    if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
      gl.deleteSync(this.fences.shift()!)
      this.blockedSince = undefined
    } else this.stopTracking()
    return false
  }

  // Intercept only the final FXAA draw. The rest of the world, including
  // shadows and reflections, uses the original renderer during preparation.
  prepare(draw: () => void) {
    const r = this.renderer
    const render = r.render
    r.render = (pass, lens) => {
      if (!r.getRenderTarget() && lens instanceof THREE.OrthographicCamera) {
        const mat = (pass.children[0] as THREE.Mesh | undefined)?.material
        if (mat instanceof THREE.ShaderMaterial && mat.uniforms.tDiffuse && mat.uniforms.resolution) {
          this.pending = { pass, lens }
          this.flushScene()
          return
        }
      }
      render.call(r, pass, lens)
    }
    try {
      draw()
    } finally {
      r.render = render
    }
  }

  present() {
    this.cancelTimer()
    const frame = this.pending
    if (!frame) return false
    this.pending = undefined
    this.renderer.setRenderTarget(null)
    this.renderer.render(frame.pass, frame.lens)
    return true
  }

  get waiting() { return this.pending !== undefined }
}

// The performance runner samples the same counter on scenic and streamed
// roads. Advance only after the final pass, including a synchronous draw.
// Ordinary rides skip both the counter and the DOM writes.
export function rideCounter(
  canvas: HTMLCanvasElement,
  enabled: boolean,
  onPresent?: (preparedAt: number, started: number) => void,
) {
  if (!enabled) return onPresent
  let frames = 0
  canvas.dataset.rideFrame = '0'
  return (preparedAt: number, started: number) => {
    canvas.dataset.rideFrame = String(++frames)
    onPresent?.(preparedAt, started)
  }
}

// A stand-in AudioContext for the unit tests: it records the nodes the engine builds, the automation
// it sets on their parameters and which sources were started and stopped, and plays nothing.
// Only what ambient-engine.ts and ambient-synth.ts use is here.

export class FakeParam {
  value: number
  /** Last setTargetAtTime target and its time constants, in call order */
  targets: Array<{ v: number; t: number; tc: number }> = []
  ramps = 0
  constructor(v = 0) { this.value = v }
  setValueAtTime(v: number) { this.value = v; return this }
  linearRampToValueAtTime(v: number) { this.value = v; this.ramps++; return this }
  exponentialRampToValueAtTime(v: number) { this.value = v; this.ramps++; return this }
  setTargetAtTime(v: number, t: number, tc: number) { this.targets.push({ v, t, tc }); return this }
  get target(): number { return this.targets.length ? this.targets[this.targets.length - 1].v : this.value }
}

export class FakeNode {
  kind = 'node'
  connections: FakeNode[] = []
  disconnected = false
  started = false
  stopped = false
  connect(n: FakeNode) { this.connections.push(n); return n }
  disconnect() { this.disconnected = true }
  start() { this.started = true }
  stop() { this.stopped = true }
}

export class FakeGain extends FakeNode { kind = 'gain'; gain = new FakeParam(1) }
export class FakeBiquad extends FakeNode { kind = 'biquad'; type = 'lowpass'; frequency = new FakeParam(350); Q = new FakeParam(1) }
export class FakeOsc extends FakeNode { kind = 'osc'; type = 'sine'; frequency = new FakeParam(440); detune = new FakeParam(0) }
export class FakeSource extends FakeNode { kind = 'source'; buffer: unknown = null; loop = false; playbackRate = new FakeParam(1) }
export class FakeDelay extends FakeNode { kind = 'delay'; delayTime = new FakeParam(0) }
export class FakeCompressor extends FakeNode {
  kind = 'compressor'
  threshold = new FakeParam(-24)
  knee = new FakeParam(30)
  ratio = new FakeParam(12)
  attack = new FakeParam(0.003)
  release = new FakeParam(0.25)
}
export class FakePanner extends FakeNode { kind = 'panner'; pan = new FakeParam(0) }

export class FakeAudioContext {
  currentTime = 0
  state: 'running' | 'suspended' | 'closed' = 'running'
  destination = new FakeNode()
  sampleRate = 48000
  resumes = 0
  suspends = 0
  closed = false
  gains: FakeGain[] = []
  biquads: FakeBiquad[] = []
  oscs: FakeOsc[] = []
  sources: FakeSource[] = []
  panners: FakePanner[] = []
  compressors: FakeCompressor[] = []
  createBuffer(_ch: number, len: number, rate: number) {
    const data = new Float32Array(len)
    return { duration: len / rate, length: len, sampleRate: rate, getChannelData: () => data }
  }
  createGain() { const n = new FakeGain(); this.gains.push(n); return n }
  createBiquadFilter() { const n = new FakeBiquad(); this.biquads.push(n); return n }
  createOscillator() { const n = new FakeOsc(); this.oscs.push(n); return n }
  createBufferSource() { const n = new FakeSource(); this.sources.push(n); return n }
  createDelay() { return new FakeDelay() }
  createDynamicsCompressor() { const n = new FakeCompressor(); this.compressors.push(n); return n }
  createStereoPanner() { const n = new FakePanner(); this.panners.push(n); return n }
  resume() { this.resumes++; this.state = 'running'; return Promise.resolve() }
  suspend() { this.suspends++; this.state = 'suspended'; return Promise.resolve() }
  close() { this.closed = true; this.state = 'closed'; return Promise.resolve() }
  /** Sources and oscillators started and not stopped: the voices alive */
  get live(): number {
    return [...this.sources, ...this.oscs].filter((n) => n.started && !n.stopped).length
  }
}

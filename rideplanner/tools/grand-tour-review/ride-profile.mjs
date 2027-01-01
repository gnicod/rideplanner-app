// Diagnostic run only. The driver can change its scheduling under timer
// queries. Always measure FPS separately, with GPU_PROFILE unset.
// Automatic resolution can own the elapsed-query target. Use fixed effects for mixed runs.
export function profileRide(renderer, scene) {
  const gl = renderer.getContext()
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  if (!ext) throw new Error('GPU profiling needs EXT_disjoint_timer_query_webgl2')
  if (gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) throw new Error('GPU timer already in use')
  gl.getParameter(ext.GPU_DISJOINT_EXT) // clear any previous sample
  const render = renderer.render
  const shadow = renderer.shadowMap.render
  const upload = gl.bufferSubData
  const samples = []
  let current
  let pass
  const begin = (name) => {
    const query = gl.createQuery()
    if (!query) throw new Error('GPU could not allocate a timer query')
    gl.beginQuery(ext.TIME_ELAPSED_EXT, query)
    pass = { name, query, start: performance.now(), calls: renderer.info.render.calls }
    current.passes.push(pass)
  }
  const end = () => {
    pass.cpuMs = performance.now() - pass.start
    pass.calls = renderer.info.render.calls - pass.calls
    gl.endQuery(ext.TIME_ELAPSED_EXT)
    pass = undefined
  }
  gl.bufferSubData = function (_target, _offset, data, from = 0, length = 0) {
    if (current) {
      // WebGL2 measures source offsets and lengths in array elements.
      // Omitting length or setting it to zero means the remaining data.
      const stride = data.BYTES_PER_ELEMENT ?? 1
      const bytes = length ? length * stride : data.byteLength - from * stride
      current.uploads++
      current.uploadBytes += bytes
      current.largestUpload = Math.max(bytes, current.largestUpload)
    }
    return upload.apply(this, arguments)
  }
  renderer.shadowMap.render = function (lights, world) {
    if (world !== scene || !pass) return shadow.apply(this, arguments)
    end()
    begin('shadows')
    const result = shadow.apply(this, arguments)
    end()
    begin('main')
    return result
  }
  renderer.render = function (world) {
    if (pass || (!current && world !== scene)) return render.apply(this, arguments)
    if (world === scene) {
      current = { passes: [], uploads: 0, uploadBytes: 0, largestUpload: 0 }
      samples.push(current)
      begin('prepare')
    } else {
      const uniforms = world.children.find((x) => x.isMesh)?.material?.uniforms
      begin(uniforms?.uThemeMode ? 'grading' : uniforms?.dir ? 'blur' : uniforms?.halo ? 'bright' : 'post')
    }
    const result = render.apply(this, arguments)
    end()
    return result
  }
  return async function finish() {
    renderer.render = render
    renderer.shadowMap.render = shadow
    gl.bufferSubData = upload
    if (pass) end()
    // Never force completion with a synchronous read on the timed path.
    const all = samples.flatMap((s) => s.passes)
    try {
      const ready = (p) => gl.getQueryParameter(p.query, gl.QUERY_RESULT_AVAILABLE)
      for (let i = 0; i < 30 && all.length && !ready(all.at(-1)); i++) await new Promise(requestAnimationFrame)
      if (gl.getParameter(ext.GPU_DISJOINT_EXT)) throw new Error('Disjoint GPU clock, rerun this sample')
      const valid = []
      for (const sample of samples) {
        if (!sample.passes.every(ready)) continue
        const passes = {}
        let gpuMs = 0
        for (const p of sample.passes) {
          const value = gl.getQueryParameter(p.query, gl.QUERY_RESULT) / 1e6
          const stat = (passes[p.name] ??= { cpuMs: 0, gpuMs: 0, calls: 0 })
          stat.gpuMs += value
          stat.cpuMs += p.cpuMs
          stat.calls += p.calls
          gpuMs += value
        }
        const { uploads, uploadBytes, largestUpload } = sample
        valid.push({ gpuMs, uploads, uploadBytes, largestUpload, passes })
      }
      if (!valid.length) throw new Error('No complete GPU timings, retry with a longer sample')
      return { samples: valid, incomplete: samples.length - valid.length }
    } finally {
      for (const p of all) gl.deleteQuery(p.query)
    }
  }
}

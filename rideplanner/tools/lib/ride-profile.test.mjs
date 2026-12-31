import { expect, it, vi } from 'vitest'
import { profileRide } from '../grand-tour-review/ride-profile.mjs'

function harness() {
  let active = false
  const gl = {
    getExtension: () => ({}),
    getParameter: vi.fn(() => false),
    getQuery: () => active,
    QUERY_RESULT_AVAILABLE: 1,
    QUERY_RESULT: 2,
    createQuery: () => ({}),
    beginQuery() {
      expect(active).toBe(false)
      active = true
    },
    endQuery() {
      expect(active).toBe(true)
      active = false
    },
    getQueryParameter: (_query, parameter) => parameter === 1 ? true : 1500000,
    deleteQuery: vi.fn(),
    bufferSubData() {},
  }
  const scene = {}
  const renderer = {
    getContext: () => gl,
    shadowMap: { render() { renderer.info.render.calls += 3 } },
    info: { render: { calls: 0 } },
    render(world) {
      if (world === scene) {
        gl.bufferSubData(0, 0, new Uint32Array(128), 62, 4)
        gl.bufferSubData(0, 0, new Uint16Array(32), 20, 0)
        gl.bufferSubData(0, 0, new Uint8Array(64).subarray(5, 14))
        renderer.shadowMap.render([], world)
        renderer.info.render.calls += 20
      } else renderer.info.render.calls++
    },
  }
  return { scene, renderer, gl }
}

it('keeps elapsed queries separate, merges blur passes and releases the renderer', async () => {
  const { scene, renderer, gl } = harness()
  const original = [renderer.render, renderer.shadowMap.render, gl.bufferSubData]
  const finish = profileRide(renderer, scene)
  renderer.render(scene)
  const blur = { children: [{ isMesh: true, material: { uniforms: { dir: {} } } }] }
  renderer.render(blur)
  renderer.render(blur)
  const profile = await finish()
  expect(profile.samples).toHaveLength(1)
  expect(profile.samples[0]).toMatchObject({
    gpuMs: 7.5, uploads: 3, uploadBytes: 49, largestUpload: 24,
    passes: { shadows: { calls: 3 }, main: { calls: 20 }, blur: { calls: 2, gpuMs: 3 } },
  })
  expect([renderer.render, renderer.shadowMap.render, gl.bufferSubData]).toEqual(original)
  expect(gl.deleteQuery).toHaveBeenCalledTimes(5)
})

it('rejects disjoint GPU timings and still frees all queries', async () => {
  const { scene, renderer, gl } = harness()
  const finish = profileRide(renderer, scene)
  renderer.render(scene)
  gl.getParameter.mockReturnValue(true)
  await expect(finish()).rejects.toThrow('Disjoint')
  expect(gl.deleteQuery).toHaveBeenCalledTimes(3)
})

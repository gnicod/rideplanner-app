import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js'
import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { lightForSpec, PostPipeline, tuneThemeLight } from '@terrae/engine/scene'
import { RIDE_THEME } from './ride-theme'
import { groupGradeSamples, creaseLoop, deferDiagonals, prepareRidePost, specializeGrade, pacingSample, rideDisplay, StageWater } from './ride-post'
import { directView } from './direct-view'
import { installDepthClear } from './ride-shadows'
import { tourAtmosphere } from '../../../packages/terrae-worlds/src/shared-scene/tour-atmosphere'
import { tourSites } from '../../../packages/terrae-worlds/src/shared-scene/tour-sites'

describe('Ride display', () => {
  it('uses the same FXAA samples on edges and rejects flat pixels before sampling the diagonals', () => {
    const original = FXAAShader.fragmentShader
    const source = deferDiagonals(original)
    const skip = source.indexOf('if ( ShouldSkipPixel( luminance ) )')
    const blend = source.indexOf('float pixelBlend = DeterminePixelBlendFactor( luminance );')
    expect(skip).toBeGreaterThan(0)
    expect(source).toContain('return textureLod( tex2D, uv, 0.0 );')
    for (const key of ['ne', 'nw', 'se', 'sw']) {
      const tap = 'luminance.' + key + ' = SampleLuminance('
      expect(source).not.toContain('l.' + key + ' = SampleLuminance(')
      expect(source.indexOf(tap)).toBeGreaterThan(skip)
      expect(source.lastIndexOf(tap)).toBeLessThan(blend)
    }
    for (const key of ['m', 'n', 'e', 's', 'w']) {
      expect(source.slice(0, skip)).toContain('l.' + key + ' = SampleLuminance(')
    }
    const changed = original.replace('l.contrast < threshold', 'l.ne < threshold')
    expect(deferDiagonals(changed)).toBe(changed)
    expect(deferDiagonals(source)).toBe(source)
  })

  it('selects the FXAA axis without changing the search steps or the distance tie', () => {
    const original = FXAAShader.fragmentShader
    const source = deferDiagonals(original)
    expect(source).toContain('edgeStep = e.isHorizontal ? vec2(texSize.x, 0.) : vec2(0., texSize.y);')
    expect(source).toContain('pDistance = e.isHorizontal ? puv.x - uv.x : puv.y - uv.y;')
    expect(source).toContain('nDistance = e.isHorizontal ? uv.x - nuv.x : uv.y - nuv.y;')
    expect(source).toContain('if ( pDistance <= nDistance )')
    const search = (s: string) => s.slice(s.indexOf('float edgeLuminance ='), s.indexOf('float pDistance, nDistance;'))
    expect(search(source)).toBe(search(original))
    for (const change of ['uvEdge.y += e.pixelStep * 0.5', 'pDistance = puv.x - uv.x']) {
      const altered = deferDiagonals(original.replace(change, change + ' + 0.01'))
      expect(altered).toContain(change + ' + 0.01')
      expect(altered).not.toContain('edgeStep = e.isHorizontal ?')
      expect(altered).not.toContain('pDistance = e.isHorizontal ?')
    }
  })

  function mockRenderer(parallel = true) {
    const start = new THREE.WebGLRenderTarget(17, 15)
    let target: THREE.WebGLRenderTarget | null = start
    const render = vi.fn(),
      flush = vi.fn()
    const compile = vi.fn()
    const renderer = {
      getRenderTarget: () => target,
      setRenderTarget: (next: THREE.WebGLRenderTarget | null) => {
        target = next
      },
      getContext: () => ({ flush }),
      extensions: { has: () => parallel },
      render,
      compile,
      capabilities: { maxSamples: 4 },
      domElement: { width: 1408, height: 792 },
      outputColorSpace: THREE.SRGBColorSpace,
    } as unknown as THREE.WebGLRenderer
    return { start, renderer, render, flush, compile }
  }

  it('specializes the four AO directions and keeps the original eight-tap shader for Epic', () => {
    const { renderer, render } = mockRenderer(false)
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera()
    const post = new PostPipeline(renderer, lightForSpec('midday'), 'full')
    const sun = new THREE.Vector3(0, 1, 0)
    const fragments: string[] = [], taps: number[] = []
    render.mockImplementation((pass: THREE.Scene) => {
      if (pass === scene) return
      const m = (pass.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material
      if (m.uniforms.aoTaps) {
        fragments.push(m.fragmentShader)
        taps.push(m.uniforms.aoTaps.value)
      }
    })
    post.render(scene, camera, sun, 0, 0)
    prepareRidePost(renderer, post, scene, camera, sun)
    for (const epic of [false, true, false]) {
      post.setEpic(epic)
      post.render(scene, camera, sun, 0, 0)
    }
    const [original, split] = fragments
    expect(taps).toEqual([4, 4, 8, 4])
    expect(fragments.slice(1)).toEqual([split, split, split])
    const loop = original.slice(original.indexOf('for (int i ='), original.indexOf('\n  }') + 4)
    expect(loop).toContain('if (i >= aoTaps) break;')
    expect(split).toContain('if (aoTaps == 4)')
    expect(split).toContain(loop.replace('i < 8', 'i < 4').replace('if (i >= aoTaps) break;', ''))
    expect(split).toContain('else {\n' + loop)
    expect(creaseLoop(split)).toBe(split)
    const unknown = original.replace('i >= aoTaps', 'i > aoTaps')
    expect(creaseLoop(unknown)).toBe(unknown)
    post.dispose()
  })

  it('keeps the ride grade checks for both signs of infinity and the finite ceiling', () => {
    const { start, renderer, render } = mockRenderer(false)
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera()
    const post = new PostPipeline(renderer, lightForSpec('midday'), 'full')
    post.setTheme(RIDE_THEME)
    const sun = new THREE.Vector3(0, 1, 0)
    prepareRidePost(renderer, post, scene, camera, sun)
    let shader = ''
    render.mockImplementation((pass: THREE.Scene) => {
      if (pass === scene) return
      const m = (pass.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material
      if (m.uniforms.uThemeMode) shader = m.fragmentShader
    })
    post.render(scene, camera, sun, 0, 0)
    expect(shader).toContain('floatBitsToUint(c) & uvec3(0x7fffffffu)')
    expect(shader).toContain('max(max(magnitude.r, magnitude.g), magnitude.b) >= 0x7f800000u')
    expect(shader).toContain('!all(lessThanEqual(c, vec3(1e30)))')
    expect(shader).toContain('fallback, bvec3(invalid)')
    expect(shader).not.toContain('return badf(c.r)')
    expect(shader.match(/<= 0x42800000u/g)).toHaveLength(2)
    expect(shader).toContain('centre = sane(centre, hazeColor, 64.0)')
    expect(shader).toContain('sane(wide, vec3(0.0), 64.0)')
    // The full-resolution centre and both independent bloom reads are
    // adjacent. The actual blend stays after reflections, AO and haze.
    const order = [
      'vec4 col4 = texture2D(tColor, cuv);',
      'vec3 narrow = texture2D(tBloom, vUv).rgb;',
      'vec3 wide = texture2D(tBloomWide, vUv).rgb;',
      'vec3 col = sane(col4.rgb, hazeColor, 1024.0);',
      'texture2D(tAO, vUv).r',
      'if (rayAmt > 0.0) {',
      'col += bl * bloomAmt;',
      'col = aces(col * exposure);',
    ].map(step => shader.indexOf(step))
    expect(order[0]).toBeGreaterThan(0)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(shader.match(/texture2D\(tBloom(Wide)?,/g)).toHaveLength(2)
    expect(groupGradeSamples(shader)).toBe(shader)
    const light = shader.replace('const float useWide = 1.0;', 'uniform float useWide;')
    expect(groupGradeSamples(light)).toBe(light)
    // Every non-finite bit pattern must miss, including signed NaNs.
    const raw = new Uint32Array([0, 1, 0x3f800000, 0x42800000, 0x42800001, 0x80000000,
      0x80800000, 0x7f7fffff, 0x7f800000, 0xff800000, 0x7fc00000, 0xffc00001])
    const values = new Float32Array(raw.buffer)
    for (let i = 0; i < raw.length; i++) {
      const value = values[i]
      expect(raw[i] <= 0x42800000).toBe(Number.isFinite(value) && value >= 0 && value <= 64 && !Object.is(value, -0))
    }
    post.dispose()
    start.dispose()
  })

  it.each([true, false])('uses the real theme during preparation, with parallel shader support %s', (parallel) => {
    const { start, renderer, render, flush, compile } = mockRenderer(parallel)
    const scene = new THREE.Scene(),
      camera = new THREE.PerspectiveCamera()
    const post = new PostPipeline(renderer, lightForSpec('midday'), 'full')
    post.setTheme(RIDE_THEME)
    const refresh = prepareRidePost(renderer, post, scene, camera, new THREE.Vector3(0, 1, 0))
    expect(refresh).toBeDefined()
    expect(renderer.render).toBe(render)
    expect(render).not.toHaveBeenCalled()
    expect(renderer.getRenderTarget()).toBe(start)
    expect(compile.mock.calls.length).toBe(parallel ? 5 : 0)
    expect(flush).toHaveBeenCalledTimes(parallel ? 1 : 0)
    const programs: string[] = []
    render.mockImplementation((pass: THREE.Scene) => {
      if (pass === scene) return
      const m = (pass.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material
      if (m.uniforms.uThemeMode) programs.push(m.fragmentShader)
    })
    for (const theme of [RIDE_THEME, 'facets', RIDE_THEME] as const) {
      post.setTheme(theme)
      refresh!()
      post.render(scene, camera, new THREE.Vector3(0, 1, 0), 0, 0)
    }
    expect(programs[0]).toContain('const float uThemeMode = 6.0;')
    expect(programs[1]).toContain('const float uThemeMode = 0.0;')
    expect(programs[1]).toContain('return badf(c.r)')
    expect(programs[0]).toContain('if ((dist > 90. && sky < .5) || cap.x > 0. || deck.x > 0.)')
    expect(programs[0]).toContain('if (l < 0.32) {')
    expect(programs[0]).toContain('} else if (l > 0.5) {')
    expect(programs[1]).not.toContain('if (l < 0.32) {')
    expect(programs[0]).toContain('col = clamp(ground, 0., 1.);')
    expect(programs[0]).toContain('col = clamp(air, 0., 1.);')
    expect(programs[0]).not.toContain('mix(ground, air, sky)')
    expect(programs[0]).toContain('if (dist > 90.) {')
    expect(programs[1]).not.toContain('if (dist > 90.')
    expect(programs[2]).toBe(programs[0])
    post.dispose()
    start.dispose()
  })

  it('prepares both water paths and restores reflections on the first frame that draws water', () => {
    const { renderer, render, compile, start } = mockRenderer()
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera()
    const sun = new THREE.Vector3(0, 1, 0)
    const post = new PostPipeline(renderer, lightForSpec('midday'), 'full')
    post.setTheme(RIDE_THEME)
    post.setReflections(true)
    const water = new StageWater()
    const river = new THREE.ShaderMaterial()
    const before = vi.fn()
    river.onBeforeRender = before
    water.track(river)
    const warmed: string[] = []
    const quad = (pass: THREE.Scene) => (pass.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material
    compile.mockImplementation((pass: THREE.Scene) => {
      const m = quad(pass)
      if (m.uniforms.uThemeMode) warmed.push(m.fragmentShader)
    })
    prepareRidePost(renderer, post, scene, camera, sun, water)
    expect(warmed).toHaveLength(2)
    expect(warmed[0]).toContain('const float ssr = 0.0;')
    expect(warmed[1]).toContain('uniform float ssr;')
    const glow = 'vec3 narrow = texture2D(tBloom, vUv).rgb;'
    const mirror = 'if (ssr > 0.5 && col4.a <'
    for (const shader of warmed) {
      expect(shader.indexOf(mirror)).toBeGreaterThan(0)
      expect(shader.indexOf(glow)).toBeGreaterThan(0)
      expect(shader.indexOf('col += bl * bloomAmt;')).toBeGreaterThan(shader.indexOf('if (rayAmt > 0.0)'))
    }
    expect(warmed[0].indexOf(glow)).toBeGreaterThan(warmed[0].indexOf(mirror))
    expect(warmed[1].indexOf(glow)).toBeLessThan(warmed[1].indexOf(mirror))
    expect(water.drawn).toBe(false)
    const draws: string[] = []
    const args = [] as unknown as Parameters<typeof river.onBeforeRender>
    render.mockImplementation((pass: THREE.Scene) => {
      if (pass === scene) return
      const m = quad(pass)
      if (m.uniforms.uThemeMode) {
        m.onBeforeRender(...args)
        expect(m.uniforms.ssr.value).toBe(1)
        draws.push(m.fragmentShader)
      }
    })
    for (const visible of [false, true, true, false]) {
      water.drawn = false
      if (visible) river.onBeforeRender(...args)
      post.render(scene, camera, sun, 0, 0)
    }
    expect(before).toHaveBeenCalledTimes(2)
    expect(draws).toEqual([warmed[0], warmed[1], warmed[1], warmed[0]])
    river.dispose()
    post.dispose()
    start.dispose()
  })

  it('leaves unrecognised atmosphere curves, Alpine Light and incomplete shader variants alone', () => {
    const { renderer, render, start } = mockRenderer(false)
    const scene = new THREE.Scene()
    const post = new PostPipeline(renderer, lightForSpec('midday'), 'full')
    post.setTheme(RIDE_THEME)
    let original = ''
    render.mockImplementation((pass: THREE.Scene) => {
      if (pass === scene) return
      const m = (pass.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material
      if (m.uniforms.uThemeMode) original = m.fragmentShader
    })
    post.render(scene, new THREE.PerspectiveCamera(), new THREE.Vector3(0, 1, 0), 0, 0)
    const overlap = original.replace('smoothstep(0.5, 1.0, l)', 'smoothstep(0.3, 1.0, l)')
    const grade = new THREE.ShaderMaterial({ fragmentShader: overlap, uniforms: { uThemeMode: { value: 6 } } })
    specializeGrade(grade)
    expect(grade.fragmentShader).toContain('smoothstep(0.3, 1.0, l)')
    expect(grade.fragmentShader).not.toContain('if (l < 0.32) {')
    grade.dispose()
    expect(original).toContain('uniform float uThemeMode;')
    for (const source of [
      '#define ALPINE_LIGHT\n' + original,
      original.replace('max(dist - 900.0, 0.0)', 'max(dist - 3.0, 0.0)'),
      original.replace('float sky = step(', 'float sky = smoothstep(0.9, '),
      original.replace('mix(ground, air, sky)', 'mix(ground, air, sky * .5)'),
      original.replace('float distant =', 'float distant='),
      original.replace('if (rayAmt > 0.0)', 'if (rayAmt != 0.0)'),
    ]) {
      const m = new THREE.ShaderMaterial({ fragmentShader: source, uniforms: { uThemeMode: { value: 6 } } })
      specializeGrade(m)
      expect(m.fragmentShader).toEqual(source.replace('uniform float uThemeMode;', 'const float uThemeMode = 6.0;'))
      m.dispose()
    }
    post.dispose()
    start.dispose()
  })

  it('flushes only paced integrated draws on small canvases', () => {
    const { renderer, flush } = mockRenderer()
    const display = rideDisplay('Intel HD Graphics 620', renderer)
    display.submit(false)
    rideDisplay('Intel Arc A750', renderer).submit(true)
    rideDisplay('Adreno', renderer).submit(true)
    expect(flush).not.toHaveBeenCalled()
    display.submit(true)
    expect(flush).toHaveBeenCalledOnce()
    renderer.domElement.width = 1920
    renderer.domElement.height = 1080
    display.submit(true)
    expect(flush).toHaveBeenCalledOnce()
    renderer.domElement.width = 900
    renderer.domElement.height = 1600
    display.submit(true)
    expect(flush).toHaveBeenCalledOnce()
    renderer.domElement.width = 800
    renderer.domElement.height = 1400
    display.submit(true)
    expect(flush).toHaveBeenCalledTimes(2)
  })

  it('holds the presentation canvas through automatic scene changes, including recovery', () => {
    const { renderer } = mockRenderer()
    const post = { setSize: vi.fn(), sceneTarget: () => ({}) } as unknown as PostPipeline
    let ratio = 1
    renderer.getPixelRatio = () => ratio
    const resize = vi.fn((_w: number, _h: number, r: number) => { ratio = r })
    renderer.setDrawingBufferSize = resize
    const display = rideDisplay('Intel HD Graphics 620', renderer)
    const apply = () => display.resize(780, 360, 3, true, true, post)
    apply()
    apply()
    const ceiling = Math.sqrt(1_440_000 / (780 * 360))
    expect(resize).toHaveBeenCalledWith(780, 360, ceiling)
    for (let i = 0; i < 80; i++) if (display.resolution.step(40)) apply()
    expect(post.setSize).toHaveBeenLastCalledWith(780, 360, ceiling * 0.88)
    expect(display.sceneHeight).toBe(717)
    for (let i = 0; i < 500; i++) if (display.resolution.step(16)) apply()
    expect(post.setSize).toHaveBeenLastCalledWith(780, 360, ceiling)
    expect(resize).toHaveBeenCalledOnce()
    display.resize(360, 780, 3, true, true, post)
    expect(resize).toHaveBeenLastCalledWith(360, 780, ceiling)
    display.resize(360, 780, 3, false, true, post)
    expect(resize).toHaveBeenLastCalledWith(360, 780, 3)
    expect(post.setSize).toHaveBeenLastCalledWith(360, 780, 3)
  })

  it('keeps canvas and scene matched for direct rendering and respects detail caps', () => {
    const { renderer } = mockRenderer()
    const post = { setSize: vi.fn(), sceneTarget: () => null } as unknown as PostPipeline
    const resize = vi.fn()
    renderer.setDrawingBufferSize = resize
    renderer.getPixelRatio = () => 1
    const display = rideDisplay('Adreno', renderer)
    for (let i = 0; i < 80; i++) display.resolution.step(40)
    display.resize(780, 360, 2, true, true, post)
    expect(resize).toHaveBeenLastCalledWith(780, 360, 2 * 0.88)
    expect(post.setSize).toHaveBeenLastCalledWith(780, 360, 2 * 0.88)
  })

  it('keeps the filtered sun mask in one channel after a turn towards a low sun', () => {
    const { renderer, render, start } = mockRenderer(false)
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera()
    const post = new PostPipeline(renderer, lightForSpec('midday'), 'full')
    prepareRidePost(renderer, post, scene, camera, new THREE.Vector3(0, 1, 0))
    post.setSize(1920, 1080, 1)
    post.setLight(lightForSpec('golden'))
    const rays: THREE.WebGLRenderTarget[] = []
    render.mockImplementation((pass: THREE.Scene) => {
      if (pass === scene) return
      const m = (pass.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material
      if (m.uniforms.tMask) {
        rays.push(renderer.getRenderTarget()!)
        expect(m.uniforms.tMask.value.format).toBe(THREE.RGBAFormat)
      }
      if (m.uniforms.tRays) expect(m.uniforms.tRays.value).toBe(rays[0].texture)
    })
    post.render(scene, camera, new THREE.Vector3(0, .1, -1).normalize(), 0, 0)
    expect(rays).toHaveLength(1)
    const [mask] = rays
    expect([mask.width, mask.height, mask.depthBuffer]).toEqual([480, 270, false])
    expect(mask.texture.type).toBe(THREE.UnsignedByteType)
    expect(mask.texture.format).toBe(THREE.RedFormat)
    expect(mask.texture.magFilter).toBe(THREE.LinearFilter)
    post.dispose()
    start.dispose()
  })

  it('skips clears only on fully overwritten offscreen buffers, including both blur targets', () => {
    const { renderer, render, start } = mockRenderer()
    const post = new PostPipeline(renderer, lightForSpec('midday'), 'full')
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), sun = new THREE.Vector3()
    const covered = new WeakSet<THREE.WebGLRenderTarget>()
    prepareRidePost(renderer, post, scene, camera, sun, undefined, covered)
    const buffers = new Set<THREE.WebGLRenderTarget>()
    const clear = vi.fn()
    renderer.clear = clear
    const restore = installDepthClear(renderer, new THREE.DirectionalLight().shadow, covered)
    render.mockImplementation((pass: THREE.Scene) => {
      const current = renderer.getRenderTarget()
      clear.mockClear()
      renderer.clear()
      if (pass === scene || !current || current.depthBuffer) {
        expect(clear).toHaveBeenCalledOnce()
      } else if (covered.has(current)) {
        expect(clear).not.toHaveBeenCalled()
        buffers.add(current)
      }
    })
    post.render(scene, camera, sun, 0, 0)
    expect(buffers.size).toBeGreaterThanOrEqual(3)
    expect([...buffers].some(b => b.texture.format === THREE.RedFormat)).toBe(true)
    const buffer = [...buffers][0]
    renderer.setRenderTarget(buffer)
    clear.mockClear()
    buffer.scissorTest = true
    renderer.clear()
    buffer.scissorTest = false
    buffer.viewport.z--
    renderer.clear()
    expect(clear).toHaveBeenCalledTimes(2)
    buffer.viewport.z++
    renderer.clear()
    expect(clear).toHaveBeenCalledTimes(2)
    restore()
    expect(renderer.clear).toBe(clear)
    renderer.setRenderTarget(start)
    post.dispose()
    start.dispose()
  })

  it('uses a single half-float channel only for ambient occlusion', () => {
    const { renderer, compile, start } = mockRenderer()
    const post = new PostPipeline(renderer, lightForSpec('midday'), 'full')
    const targets: THREE.Texture[] = []
    compile.mockImplementation((pass: THREE.Scene) => {
      const m = (pass.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material
      const target = renderer.getRenderTarget()
      if (!target || target === start) return
      if (m.uniforms.aoTaps) targets.push(target.texture)
      else expect(target.texture.format).not.toBe(THREE.RedFormat)
    })
    prepareRidePost(renderer, post, new THREE.Scene(), new THREE.PerspectiveCamera(), new THREE.Vector3())
    expect(targets).toHaveLength(1)
    expect(targets[0]).toMatchObject({ format: THREE.RedFormat, type: THREE.HalfFloatType })
    post.dispose()
    start.dispose()
  })

  it('restores the original pass and target on preparation failure', () => {
    const { renderer, render, compile, start } = mockRenderer()
    const post = new PostPipeline(renderer, lightForSpec('midday'), 'full')
    compile.mockImplementation(() => {
      throw Error('driver')
    })
    expect(() =>
      prepareRidePost(renderer, post, new THREE.Scene(), new THREE.PerspectiveCamera(), new THREE.Vector3()),
    ).toThrow('driver')
    expect(renderer.render).toBe(render)
    expect(renderer.getRenderTarget()).toBe(start)
    expect(specializeGrade(new THREE.ShaderMaterial())).toBeUndefined()
    post.dispose()
    start.dispose()
  })

  it('preserves geometric multisampling if a ride switches to a direct camera', () => {
    const { renderer, render, start } = mockRenderer()
    const scene = new THREE.Scene(),
      camera = new THREE.PerspectiveCamera()
    const output = directView(renderer, scene, true)
    const targets: (THREE.WebGLRenderTarget | null)[] = []
    render.mockImplementation(() => targets.push(renderer.getRenderTarget()))
    output.draw(camera)
    output.draw(camera, true)
    expect(targets[0]).toBe(targets[2])
    expect(targets[1]).toBeNull()
    expect(targets[3]).toBeNull()
    expect(targets[0]).toMatchObject({ width: 704, height: 792, samples: 4, depthBuffer: true })
    const dispose = vi.spyOn(targets[0]!, 'dispose')
    output.release()
    output.release()
    expect(dispose).toHaveBeenCalledTimes(1)
    directView(renderer, scene, false).draw(camera)
    expect(targets.slice(4)).toEqual([null])
    start.dispose()
  })

  it('retains the local sky in all 42 stages without changing other light settings', () => {
    const keys = Object.keys(tourSites) as (keyof typeof tourSites)[]
    expect(keys.length).toBe(42)
    for (const key of keys) {
      const air = tourAtmosphere(key)
      // The base layer remains translucent, even at full cloud cover.
      expect(.065 * air.veil).toBeGreaterThan(.03)
      expect(.065 * air.veil).toBeLessThan(.2)
      const noon = air.light(lightForSpec('midday'), 'midday')
      const theme = tuneThemeLight(noon, RIDE_THEME)
      const distance = theme.mid.clone().sub(noon.mid).toArray().map(Math.abs)
      const result = air.finish(theme, noon, 'midday')
      expect(
        result.mid
          .clone()
          .sub(noon.mid)
          .toArray()
          .map(Math.abs)
          .every((x, i) => x <= distance[i]),
      ).toBe(true)
      expect(result.az).toBe(noon.az)
      const morning = lightForSpec('morning')
      expect(air.finish(morning, noon, 'morning')).toEqual(lightForSpec('morning'))
    }
  })
})

it('ignores a single GPU stall and still handles sustained overload', () => {
  expect(pacingSample(1300, true, false)).toBe(0)
  expect(pacingSample(18.9, true, true)).toBe(18.9)
  expect(pacingSample(90, true, false)).toBe(66)
  expect(pacingSample(350, true, true)).toBe(66)
  expect(pacingSample(380, false, true)).toBe(100)
  expect(pacingSample(NaN, false, true)).toBe(0)
})

it('reselects the grade when heat or full effects change just before a draw', () => {
  const m = new THREE.ShaderMaterial({
    uniforms: { uThemeMode: { value: 6 }, heat: { value: 0 }, useAO: { value: 1 }, useWide: { value: 1 } },
    fragmentShader: 'uniform float uThemeMode; uniform float heat; uniform float useAO; uniform float useWide;',
  })
  const before = vi.fn()
  m.onBeforeRender = before
  const refresh = specializeGrade(m)!
  const first = m.fragmentShader
  expect(first).toContain('const float heat = 0.0;')
  expect(first).toContain('const float useAO = 1.0;')
  const version = m.version
  refresh()
  expect(m.version).toBe(version)
  m.uniforms.heat.value = 0.23
  m.uniforms.useWide.value = 0
  m.onBeforeRender(...([] as unknown as Parameters<typeof m.onBeforeRender>))
  expect(before).toHaveBeenCalledOnce()
  expect(m.fragmentShader).toContain('uniform float heat;')
  expect(m.fragmentShader).toContain('uniform float useAO;')
  expect(m.fragmentShader).toContain('uniform float useWide;')
  m.uniforms.heat.value = 0
  m.uniforms.useWide.value = 1
  refresh()
  expect(m.fragmentShader).toBe(first)
  m.dispose()
})

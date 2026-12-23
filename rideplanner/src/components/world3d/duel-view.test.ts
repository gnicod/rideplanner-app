import { describe, expect, it, vi } from 'vitest'
import { Scene, Vector2, Vector4, type PerspectiveCamera, type WebGLRenderer } from 'three'
import { createDuelView } from './duel-view'
import type { RaceRacerPosition } from '../../lib/world3d/ghost-riders'

function fixture() {
  const size = new Vector2(1024, 600)
  const viewport = new Vector4(0, 0, size.x, size.y)
  const frames: number[] = []
  const renderer = {
    getSize: (out: Vector2) => out.copy(size),
    getViewport: (out: Vector4) => out.copy(viewport),
    getScissor: (out: Vector4) => out.copy(viewport),
    getScissorTest: () => false,
    getRenderTarget: () => null,
    setRenderTarget: vi.fn(),
    setScissorTest: vi.fn(),
    setScissor: vi.fn(),
    setViewport: vi.fn(),
    render: (_: Scene, camera: PerspectiveCamera) => frames.push(camera.position.x),
  }
  const path = new Float64Array([0, 1000])
  const track = {
    n: 2,
    baseAlt: 0,
    total: 1000,
    truncated: false,
    routeTotal: 1000,
    x: path,
    s: path,
    y: new Float64Array(2),
    z: new Float64Array(2),
  }
  const draw = createDuelView(track, renderer as unknown as WebGLRenderer, new Scene())
  const riders: RaceRacerPosition[] = [
    { id: 1, distanceM: 300, lane: 1, colour: '#fff', cameraCue: { title: 'dropped', duel: [1, 2] } },
    { id: 2, distanceM: 180, lane: 1, colour: '#ff0' },
  ]
  return { size, viewport, renderer, draw, frames, riders }
}

describe('split-screen broadcast', () => {
  it('tracks two distinct riders and restores the full viewport', () => {
    const { draw, riders, frames, renderer, viewport } = fixture()
    expect(draw(riders, 200)).toBe(true)
    expect(frames).toEqual([305, 185])
    expect(renderer.setViewport).toHaveBeenNthCalledWith(2, 512, 0, 512, 600)
    expect(renderer.setViewport).toHaveBeenLastCalledWith(viewport)
    expect(renderer.setScissorTest).toHaveBeenLastCalledWith(false)
  })
  it('keeps the normal camera in portrait, outside render range or missing one rider', () => {
    const { draw, riders, frames, size } = fixture()
    expect(draw(riders.slice(0, 1), 200)).toBe(false)
    expect(draw(riders, 800)).toBe(false)
    size.set(390, 844)
    expect(draw(riders, 200)).toBe(false)
    expect(frames).toHaveLength(0)
  })
})

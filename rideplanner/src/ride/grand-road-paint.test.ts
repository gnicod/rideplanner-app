import { describe, expect, it, vi } from 'vitest'
import { banks, type Stage } from '../../packages/terrae-worlds/src/shared-scene/tour-banks'
import { climbPaint } from '../../packages/terrae-worlds/src/shared-scene/tour-paint'
import { paintLettering } from '../../packages/terrae-worlds/src/shared-scene/road-lettering'

function draw(text: string) {
  const calls = {
    save: vi.fn(), restore: vi.fn(), translate: vi.fn(), transform: vi.fn(),
    moveTo: vi.fn(), lineTo: vi.fn(), beginPath: vi.fn(), stroke: vi.fn(),
    scale: vi.fn(), fillText: vi.fn(),
  }
  paintLettering(calls as unknown as CanvasRenderingContext2D, text, '#fff', () => 0.5)
  expect(calls.save.mock.calls.length).toBe(calls.restore.mock.calls.length)
  return calls
}

describe('road lettering', () => {
  it('draws every local shout and climb name with brush strokes', () => {
    const labels = new Set(['AUPA!', 'GREMO!', 'COME ON!', 'ALLEZ!', 'VAI!', 'FORZA!', 'DAI!', 'GO!'])
    for (const key of Object.keys(banks) as Stage[]) {
      labels.add(banks[key][0])
      for (const { text } of climbPaint(key, 10000).signs) labels.add(text)
    }
    for (const label of labels) {
      const c = draw(label)
      expect(c.fillText, label).not.toHaveBeenCalled()
      expect(c.transform.mock.calls.length, label).toBeGreaterThanOrEqual(label.replaceAll(' ', '').length)
      expect(c.stroke, label).toHaveBeenCalled()
    }
  })

  it('stacks long names on the same road panel and keeps single words intact', () => {
    const row = draw('MARIE BLANQUE')
    expect(row.transform).toHaveBeenCalledTimes(12)
    expect(row.scale).toHaveBeenCalledWith(1, .5)
    expect(draw('BURDINCURUTCHETA').transform).toHaveBeenCalledTimes(16)
  })

  it('keeps accents and the full spelling of names with unsupported characters', () => {
    expect(draw('LOZÈRE').stroke.mock.calls.length).toBe(draw('LOZERE').stroke.mock.calls.length + 1)
    const c = draw('ŁÓDŹ')
    expect(c.fillText).toHaveBeenCalledWith('ŁÓDŹ', 0, expect.any(Number), expect.any(Number))
    expect(c.stroke).not.toHaveBeenCalled()
  })
})

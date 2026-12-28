import { describe, expect, it } from 'vitest'
import { CALENDAR_TEMPLATES } from '../lib/race/world-calendar'
import { calendarEventStages } from './calendar-courses'
import { previewStage } from './scenic-tours'
import { scenicRoute } from './scenic-routes'

describe('calendar-courses', () => {
  it('maps every UCR calendar event to valid playable TourCourse stages', () => {
    for (const tpl of CALENDAR_TEMPLATES) {
      const stages = calendarEventStages(tpl)
      const expectedCount = tpl.kind === 'stage' && tpl.stages ? tpl.stages.length : 1
      expect(stages).toHaveLength(expectedCount)
      for (const stage of stages) {
        const data = scenicRoute(stage)
        expect(data.elevationData.length).toBeGreaterThanOrEqual(2)
      }
    }
  })
})

it('resolves both Ardennes classics to different playable Ardennes roads', () => {
  const stages = ['liege-peaks', 'ardenne-arrow'].map(slug => {
    const event = CALENDAR_TEMPLATES.find(t => t.slug === slug)!
    const [stage] = calendarEventStages(event)
    expect(stage.world?.id).toBe('ardennes')
    expect(stage.format).toBe('road')
    const preview = previewStage(stage)
    expect(preview.durationMin).toBeGreaterThan(0)
    expect(preview.elevationGain).toBeGreaterThan(0)
    return stage
  })
  expect(stages[0].world?.route).not.toEqual(stages[1].world?.route)
})

import { worldEvent } from './world-championship'

it('rotates championship courses without changing discipline', () => {
  for (const discipline of ['road','itt'] as const) {
    const ids = new Set<string>()
    for (let edition = 1; edition <= 4; edition++) {
      const [course] = calendarEventStages(worldEvent({edition,discipline},'en'))
      expect(course.format).toBe(discipline)
      ids.add(course.id)
    }
    expect(ids.size).toBeGreaterThanOrEqual(3)
  }
})

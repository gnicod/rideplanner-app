import { describe, expect, it } from 'vitest'
import { CALENDAR_TEMPLATES } from '../lib/race/world-calendar'
import { calendarEventStages } from './calendar-courses'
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

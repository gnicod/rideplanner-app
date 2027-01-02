import { proEvent } from '../lib/race/pro-series'
import type { CalendarTemplate } from '../lib/race/world-calendar'
import { OPEN_WORLDS } from '../../packages/terrae-worlds'
import { calendarEventStages } from './calendar-courses'
import { previewStage } from './scenic-tours'

// Only resolve the selected event on My races. The catalogue reuses profiles across filters.
const previews = new Map<string, ReturnType<typeof previewStage>>()
export function seriesPreview(tpl: CalendarTemplate) {
  // The card only needs the itinerary. Compile its roads when entering.
  const event = proEvent(tpl.slug)
  if (event) {
    const places = [...new Set(event.finales.map(s => s.world))]
    return { tpl, location: places.map(id => OPEN_WORLDS[id].title.split(' · ')[0]).join(' · '),
      cover: places[0], longest: 45, minimum: 20, stages: event.finales.length, time: '20 / 30 / 45' }
  }
  const stages = calendarEventStages(tpl)
  const minutes = stages.map(course => {
    let preview = previews.get(course.id)
    if (!preview) {
      preview = previewStage(course)
      previews.set(course.id, preview)
    }
    return preview.durationMin
  })
  const shortest = Math.min(...minutes)
  const longest = Math.max(...minutes)
  // The original standalone routes predate open-world IDs.
  const places = [...new Set(stages.map(stage => {
    if (stage.world) return stage.world.id
    if (stage.style === 'gardena') return 'dolomites'
    if (stage.style === 'galibier') return 'alps'
    return stage.landscape === 'coast' || stage.landscape === 'massif' ? 'catalunya' : stage.landscape
  }))]
  const world = stages.find(s => s.world)?.world?.id ?? places[1] ?? places[0]
  const location = places.map(id => OPEN_WORLDS[id].title).join(' · ')
  const cover = stages[0].id === 'world-ardennes-discovery' ? 'ardennes-discovery' : world
  return { tpl, location, cover, longest, minimum: longest, stages: stages.length, time: shortest === longest ? String(longest) : shortest + '–' + longest }
}

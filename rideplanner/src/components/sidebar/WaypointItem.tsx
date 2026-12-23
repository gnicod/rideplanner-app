import type { PlannerWaypoint } from '../../types'
import { X, GripVertical, Mountain } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { courseMarker, courseRole } from '../../lib/course-markers'
import { usePlaceName } from '../../hooks/use-place-name'
import { useColAtPoint } from '../../hooks/use-col-at-point'

interface Props {
  waypoint: PlannerWaypoint
  index: number
  /** Number of waypoints: the last one is the finish (B) */
  count: number
  onRemove: () => void
  onDragStart: (index: number) => void
  onDragOver: (e: React.DragEvent, index: number) => void
  onDrop: (index: number) => void
  isDragOver: boolean
}

/**
 * One stop of the course list: the map marker's letter (A, 1, 2, B), the place name (the
 * col the point sits on, else Photon reverse, cached) or its coordinates while there is
 * none, and Remove
 */
export function WaypointItem({ waypoint, index, count, onRemove, onDragStart, onDragOver, onDrop, isDragOver }: Props) {
  const { t } = useTranslation()
  const marker = courseMarker(index, count)
  const role = courseRole(index, count)
  const roleName = role === 'via' ? t('waypoint.via', { n: index }) : t(`waypoint.${role}Short`)
  const street = usePlaceName(waypoint.lat, waypoint.lng)
  // A point on a col takes the col's name, not the street beside it ("Rue de la Rochette")
  const col = useColAtPoint(waypoint.lat, waypoint.lng)
  const place = col ? col.name : street
  const coords = `${waypoint.lat.toFixed(4)}, ${waypoint.lng.toFixed(4)}`
  const removeLabel = t('waypoint.removeNamed', { name: roleName.toLowerCase() })
  const isEnd = role !== 'via'
  // A col's foot or summit (added from the col sheet): removing one removes the pair
  const colLabel = waypoint.col ? t(waypoint.col.role === 'foot' ? 'cols.viaFoot' : 'cols.viaSummit', { name: waypoint.col.name }) : null

  return (
    <div
      draggable
      onDragStart={() => onDragStart(index)}
      onDragOver={(e) => onDragOver(e, index)}
      onDrop={() => onDrop(index)}
      data-testid="course-stop"
      className={`group relative flex items-center gap-2.5 py-1 pl-1.5 pr-1 rounded-control transition-colors sm:cursor-grab sm:active:cursor-grabbing ${
        isDragOver ? 'bg-accent-soft outline-1 outline-dashed outline-accent' : 'hover:bg-bg-sunken'
      }`}
    >
      {/* Drag to reorder is mouse only (HTML5 drag and drop), so the grip only shows there */}
      <div className="hidden sm:block w-3 text-text-muted opacity-0 group-hover:opacity-70 transition-opacity shrink-0" aria-hidden="true">
        <GripVertical size={13} />
      </div>
      {/* Same disc as the map marker: ink with a white rim, the letter inside */}
      <div
        aria-hidden="true"
        className={`relative z-10 w-7 h-7 rounded-full bg-bg-inverse text-text-inverse ring-2 ring-course-casing shadow-sm flex items-center justify-center font-display font-semibold tabular-nums shrink-0 ${isEnd ? 'text-[15px]' : 'text-[13px]'}`}
      >
        {marker}
      </div>
      <div className="flex-1 min-w-0 py-1">
        <div className="text-[13.5px] font-semibold leading-tight text-text-main truncate" title={place ?? undefined}>
          {place ?? roleName}
        </div>
        <div className="mt-0.5 flex gap-2 text-[11.5px] leading-tight text-text-muted tabular-nums min-w-0">
          {place && <span className="shrink-0 font-medium">{roleName}</span>}
          <span className="truncate">{place === undefined ? t('waypoint.findingName') : coords}</span>
        </div>
        {colLabel && (
          <div data-testid="course-stop-col" className="mt-0.5 flex items-center gap-1 text-[11.5px] leading-tight font-medium text-text-main min-w-0">
            <Mountain size={11} className="shrink-0 text-text-muted" aria-hidden="true" />
            <span className="truncate">{colLabel}</span>
          </div>
        )}
      </div>
      {/* Always visible: phones have no hover. 44px on phones, 36px with a mouse */}
      <button
        className="shrink-0 w-11 h-11 sm:w-9 sm:h-9 rounded-lg text-text-muted hover:bg-danger/10 hover:text-danger flex items-center justify-center transition-colors"
        onClick={onRemove}
        title={removeLabel}
        aria-label={removeLabel}
      >
        <X size={15} />
      </button>
    </div>
  )
}

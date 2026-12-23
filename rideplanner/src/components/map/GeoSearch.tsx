import { Fragment, useState, useRef, useCallback, useEffect, useId } from 'react'
import { Search, X, Loader2, MapPin, Mountain, Building2, Trees, Map as MapIcon, AlertTriangle, ChevronLeft, Plus, Flag } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { featureLabel, featureShortName, isArea, searchPlaces, type PhotonFeature } from '../../services/photon'
import { finishAt, frameExtent, removeStart, startAt, viaAt } from '../../lib/start-actions'
import { searchCols } from '../../services/cols'
import { colNameCore, isStrongColMatch, type ColSummary } from '../../lib/cols'
import { useRouteStore } from '../../store/route-store'
import { usePlaceName } from '../../hooks/use-place-name'

/** Photon is fair-use: wait for a pause in typing, and for a word worth searching */
const DEBOUNCE_MS = 400
const MIN_CHARS = 3

type Status = 'idle' | 'loading' | 'done' | 'error'

/** What kind of place, in rider words (null: the label says enough) */
function featureKind(f: PhotonFeature): 'town' | 'village' | 'pass' | 'summit' | 'station' | 'area' | null {
  const v = f.properties.osm_value
  if (isArea(f)) return 'area'
  // A commune boundary is the town for a rider: same row as the town itself
  if (v === 'city' || v === 'town' || v === 'suburb' || v === 'administrative') return 'town'
  if (v === 'village' || v === 'hamlet' || v === 'locality') return 'village'
  if (v === 'saddle' || v === 'mountain_pass') return 'pass'
  if (v === 'peak') return 'summit'
  if (v === 'station' || v === 'halt' || v === 'train_station') return 'station'
  return null
}

function FeatureIcon({ f }: { f: PhotonFeature }) {
  const v = f.properties.osm_value
  const props = { size: 15, strokeWidth: 1.75, className: 'text-text-muted shrink-0 mt-0.5' }
  if (v === 'saddle' || v === 'mountain_pass' || v === 'peak') return <Mountain {...props} />
  if (v === 'city' || v === 'town' || v === 'village' || v === 'hamlet') return <Building2 {...props} />
  if (v === 'forest' || v === 'park' || v === 'nature_reserve' || v === 'wood') return <Trees {...props} />
  if (isArea(f)) return <MapIcon {...props} />
  return <MapPin {...props} />
}

type MapCenter = Window & {
  __mapGetCenter?: () => { lng: number; lat: number } | null
  __mapFlyTo?: (center: [number, number], zoom?: number) => void
}

/** One row: a Photon place, or one of our cols */
type Result = { type: 'place'; f: PhotonFeature } | { type: 'col'; col: ColSummary; strong: boolean }

/** A place picked once the course has a start and a finish: via or finish, the rider says */
type Pending = { lng: number; lat: number; name: string; label: string }

/**
 * The start, kept in the search field once picked: "Start: Annecy ×". The × is the only
 * thing in the search that removes it (a restore, a login or the next search never do)
 */
function StartChip({ lat, lng }: { lat: number; lng: number }) {
  const { t } = useTranslation()
  const place = usePlaceName(lat, lng)
  const name = place === undefined ? '…' : place ?? `${lat.toFixed(3)}, ${lng.toFixed(3)}`
  const label = t('start.removeStart', { name })
  return (
    <span data-testid="search-start-chip" className="flex items-center h-8 ml-1.5 pl-2.5 max-w-[62%] min-w-0 shrink-0 rounded-full bg-bg-sunken text-[13px] leading-none text-text-main">
      <span className="truncate" title={name}>
        <span className="text-text-muted">{t('start.chipLabel')}</span> <span className="font-semibold">{name}</span>
      </span>
      {/* 44 px target, wider than the pill's own height */}
      <button
        type="button"
        data-testid="search-start-remove"
        onClick={removeStart}
        aria-label={label}
        title={label}
        className="w-11 h-11 -mr-1 shrink-0 flex items-center justify-center rounded-full text-text-muted hover:text-danger"
      >
        <X size={15} aria-hidden="true" />
      </button>
    </span>
  )
}

/** Zoom that frames a col and the roads up to it */
const COL_ZOOM = 12

/**
 * Places and cols in one list. Cols the name matches strongly go first; the others (the
 * closest names) after the places. Photon's own pass with a col's name is dropped: ours
 * opens the col sheet
 */
function mergeResults(places: PhotonFeature[], cols: ColSummary[], query: string): Result[] {
  const colRows: Result[] = cols.map((col) => ({ type: 'col', col, strong: isStrongColMatch(col.name, query) }))
  const colCores = new Set(cols.map((c) => colNameCore(c.name)))
  const placeRows: Result[] = places
    .filter((f) => !(featureKind(f) === 'pass' && colCores.has(colNameCore(f.properties.name ?? ''))))
    .map((f) => ({ type: 'place', f }))
  const strong = colRows.filter((r) => r.type === 'col' && r.strong)
  const weak = colRows.filter((r) => r.type === 'col' && !r.strong)
  return [...strong, ...placeRows, ...weak]
}

/**
 * "Where do you start?": a place search (Photon, OpenStreetMap). Picking a town, a pass
 * or an address puts the start there; a country or region only frames the map. Once the
 * start exists it stays as a chip in the field, and the next pick is the finish (only a
 * start yet) or, with a finish, "Add as via" / "Set as finish". A combobox for keyboards
 * and screen readers: arrows move, Enter picks, Esc steps back, then closes
 */
export function GeoSearch({ className = '', onPicked }: { className?: string; onPicked?: () => void }) {
  const { t, i18n } = useTranslation()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Result[]>([])
  const setSelectedColId = useRouteStore((s) => s.setSelectedColId)
  const [status, setStatus] = useState<Status>('idle')
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()
  const labelId = useId()
  const start = useRouteStore((s) => s.plannerWaypoints[0] ?? null)
  const pointCount = useRouteStore((s) => s.plannerWaypoints.length)
  const [pending, setPending] = useState<Pending | null>(null)
  // Only a start: the next place is the finish. A finish too: a via, or the finish moves
  const mode: 'start' | 'finish' | 'next' = !start ? 'start' : pointCount < 2 ? 'finish' : 'next'

  const search = useCallback(async (q: string) => {
    abortRef.current?.abort()
    if (q.trim().length < MIN_CHARS) { setResults([]); setStatus('idle'); return }
    const controller = new AbortController()
    abortRef.current = controller
    setStatus('loading')
    try {
      const center = (window as MapCenter).__mapGetCenter?.() ?? null
      // Places and cols side by side: either may fail without hiding the other
      const [placesResult, colsResult] = await Promise.allSettled([
        searchPlaces(q, i18n.language, center, controller.signal),
        searchCols(q),
      ])
      if (controller.signal.aborted) return
      // Place search down and no col to show: say the search is down, not "nothing found"
      if (placesResult.status === 'rejected' && (colsResult.status === 'rejected' || colsResult.value.length === 0)) throw placesResult.reason
      const features = placesResult.status === 'fulfilled' ? placesResult.value : []
      // OSM has a town, its commune boundary and its station under one name: one row each kind
      const seen = new Set<string>()
      const places = features.filter((f) => {
        const key = `${featureLabel(f)}|${featureKind(f) ?? f.properties.osm_value}`
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      setResults(mergeResults(places, colsResult.status === 'fulfilled' ? colsResult.value : [], q))
      setActiveIndex(-1)
      setStatus('done')
    } catch {
      if (controller.signal.aborted) return
      setResults([])
      setStatus('error')
    }
  }, [i18n.language])

  const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value
    setQuery(val)
    setOpen(true)
    setPending(null)
    setActiveIndex(-1)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => search(val), DEBOUNCE_MS)
  }

  useEffect(() => () => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    abortRef.current?.abort()
  }, [])

  const handleSelect = useCallback((r: Result) => {
    if (r.type === 'col') {
      // A col opens its sheet: the rider picks a side (or not) from there
      setSelectedColId(r.col.id)
      ;(window as MapCenter).__mapFlyTo?.([r.col.lon, r.col.lat], COL_ZOOM)
      setQuery('')
      setOpen(false)
      setResults([])
      setStatus('idle')
      onPicked?.()
      return
    }
    const f = r.f
    const [lng, lat] = f.geometry.coordinates
    if (isArea(f) && f.properties.extent) {
      frameExtent(f.properties.extent)
      setQuery(featureLabel(f))
    } else {
      const name = featureShortName(f) ?? featureLabel(f)
      if (mode === 'next') {
        // Via or finish: the rider says which, the list turns into the two choices
        setPending({ lng, lat, name, label: featureLabel(f) })
        setActiveIndex(0)
        return
      }
      if (mode === 'finish') finishAt(lng, lat, name)
      else startAt(lng, lat, name)
      setQuery('')
      onPicked?.()
    }
    setOpen(false)
    setResults([])
    setStatus('idle')
  }, [onPicked, setSelectedColId, mode])

  const finishPending = (as: 'via' | 'finish') => {
    if (!pending) return
    if (as === 'via') viaAt(pending.lng, pending.lat, pending.name)
    else finishAt(pending.lng, pending.lat, pending.name)
    setPending(null)
    setQuery('')
    setOpen(false)
    setResults([])
    setStatus('idle')
    onPicked?.()
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      // The two choices step back to the results first
      if (pending) { e.preventDefault(); setPending(null); setActiveIndex(-1); return }
      if (open) { e.preventDefault(); setOpen(false) }
      return
    }
    if (pending && open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        setActiveIndex((i) => (i === 0 ? 1 : 0))
      } else if (e.key === 'Enter') {
        e.preventDefault()
        finishPending(activeIndex === 1 ? 'finish' : 'via')
      }
      return
    }
    if (!open || results.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((i) => (i + 1) % results.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((i) => (i <= 0 ? results.length - 1 : i - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      handleSelect(results[activeIndex >= 0 ? activeIndex : 0])
    }
  }

  const clear = () => {
    abortRef.current?.abort()
    setPending(null)
    setQuery('')
    setResults([])
    setStatus('idle')
    setOpen(false)
    inputRef.current?.focus()
  }

  // Close on a press outside
  useEffect(() => {
    const handler = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', handler)
    return () => document.removeEventListener('pointerdown', handler)
  }, [])

  const showList = open && query.trim().length >= MIN_CHARS && status !== 'idle'
  const hasStrongCol = results.some((r) => r.type === 'col' && r.strong)
  const firstWeakCol = results.findIndex((r) => r.type === 'col' && !r.strong)
  const statusText = status === 'loading' && results.length === 0
    ? t('start.searching')
    : status === 'done' && results.length === 0
      ? t('start.noResults', { query: query.trim() })
      : status === 'error'
        ? t(mode === 'start' ? 'start.searchError' : 'start.searchErrorNext')
        : ''
  const label = t(mode === 'start' ? 'start.searchLabel' : mode === 'finish' ? 'start.finishLabel' : 'start.nextLabel')
  const placeholder = t(mode === 'start' ? 'start.searchPlaceholder' : mode === 'finish' ? 'start.finishPlaceholder' : 'start.nextPlaceholder')

  return (
    // `className` places it: `relative` by default, or absolute over the map on phones
    <div ref={rootRef} className={className || 'relative'}>
      <label id={labelId} className="sr-only">{label}</label>
      <div className="relative flex items-center h-11 sm:h-12 bg-bg-card rounded-control border border-border-strong shadow-float sm:shadow-sm focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/25 transition-colors">
        {start
          ? <StartChip lat={start.lat} lng={start.lng} />
          : <Search size={17} className="absolute left-3.5 text-text-muted pointer-events-none" aria-hidden="true" />}
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-labelledby={labelId}
          aria-autocomplete="list"
          aria-expanded={showList && (results.length > 0 || pending !== null)}
          aria-controls={listId}
          aria-activedescendant={activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
          autoComplete="off"
          enterKeyHint="search"
          value={query}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          onFocus={() => setOpen(true)}
          placeholder={placeholder}
          className={`min-w-0 flex-1 h-full ${start ? 'pl-2' : 'pl-10'} ${query || status === 'loading' ? 'pr-11' : 'pr-3'} bg-transparent text-base sm:text-[15px] text-text-main placeholder:text-text-muted outline-none rounded-control [&::-webkit-search-cancel-button]:hidden text-ellipsis`}
        />
        {status === 'loading' && (
          <Loader2 size={16} className="absolute right-3.5 text-accent animate-spin" aria-hidden="true" />
        )}
        {query && status !== 'loading' && (
          <button
            type="button"
            onClick={clear}
            aria-label={t('start.clearSearch')}
            title={t('start.clearSearch')}
            className="absolute right-0.5 w-11 h-11 flex items-center justify-center rounded-control text-text-muted hover:text-text-main"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Polite live region: loading, nothing found, or the service is down */}
      <p role="status" aria-live="polite" className="sr-only">
        {statusText || (status === 'done' ? t('start.resultCount', { count: results.length }) : '')}
      </p>

      {showList && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-bg-card border border-border rounded-card shadow-2xl overflow-hidden">
          {pending ? (
            <>
              <div className="flex items-center gap-1 pr-3 border-b border-border">
                <button
                  type="button"
                  data-testid="search-choice-back"
                  onClick={() => { setPending(null); setActiveIndex(-1); inputRef.current?.focus() }}
                  aria-label={t('start.backToResults')}
                  title={t('start.backToResults')}
                  className="w-11 h-11 shrink-0 flex items-center justify-center text-text-muted hover:text-text-main"
                >
                  <ChevronLeft size={17} aria-hidden="true" />
                </button>
                <span className="min-w-0 truncate text-[13.5px] font-semibold text-text-main">{pending.label}</span>
              </div>
              <ul id={listId} role="listbox" aria-labelledby={labelId} className="py-1">
                {(['via', 'finish'] as const).map((as, i) => (
                  <li
                    key={as}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === activeIndex}
                    data-testid={as === 'via' ? 'search-add-via' : 'search-set-finish'}
                    onPointerEnter={() => setActiveIndex(i)}
                    onClick={() => finishPending(as)}
                    className={`min-h-11 flex items-center gap-2.5 px-3 py-2 cursor-pointer text-[13.5px] font-semibold text-text-main ${i === activeIndex ? 'bg-bg-sunken' : ''}`}
                  >
                    {as === 'via'
                      ? <Plus size={15} strokeWidth={2} className="text-accent shrink-0" aria-hidden="true" />
                      : <Flag size={15} strokeWidth={2} className="text-accent shrink-0" aria-hidden="true" />}
                    {t(as === 'via' ? 'start.addAsVia' : 'start.setAsFinish')}
                  </li>
                ))}
              </ul>
            </>
          ) : results.length > 0 && (
            <ul id={listId} role="listbox" aria-labelledby={labelId} className="max-h-72 overflow-y-auto py-1">
              {results.map((r, i) => (
                <Fragment key={r.type === 'col' ? `col-${r.col.id}` : `${r.f.geometry.coordinates.join(',')}-${i}`}>
                  {/* No col by that name: the cols that follow are the closest names */}
                  {r.type === 'col' && !r.strong && i === firstWeakCol && !hasStrongCol && (
                    <li role="presentation" data-testid="col-search-miss" className="px-3 pt-2 pb-1 text-[12px] leading-snug text-text-muted border-t border-border first:border-t-0">
                      {t('cols.searchMiss', { query: query.trim() })}
                    </li>
                  )}
                  <li
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === activeIndex}
                    data-testid={r.type === 'col' ? 'col-search-result' : undefined}
                    onPointerEnter={() => setActiveIndex(i)}
                    onClick={() => handleSelect(r)}
                    className={`min-h-11 flex items-start gap-2.5 px-3 py-2 cursor-pointer ${i === activeIndex ? 'bg-bg-sunken' : ''}`}
                  >
                    {r.type === 'col' ? (
                      <>
                        <Mountain size={15} strokeWidth={1.75} className="text-text-main shrink-0 mt-0.5" aria-hidden="true" />
                        <span className="flex flex-col min-w-0">
                          <span className="text-[13.5px] leading-snug font-semibold text-text-main">{r.col.name}</span>
                          <span className="text-[12px] leading-snug text-text-muted tabular-nums">
                            {[t('cols.kind'), r.col.ele !== null ? t('cols.ele', { ele: Math.round(r.col.ele) }) : null, r.col.country ?? null].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                      </>
                    ) : (
                      <>
                        <FeatureIcon f={r.f} />
                        <span className="flex flex-col min-w-0">
                          <span className="text-[13.5px] leading-snug text-text-main">{featureLabel(r.f)}</span>
                          {featureKind(r.f) && <span className="text-[12px] leading-snug text-text-muted">{t(`start.kind.${featureKind(r.f)}`)}</span>}
                        </span>
                      </>
                    )}
                  </li>
                </Fragment>
              ))}
            </ul>
          )}
          {statusText && !pending && (
            <p className={`flex items-start gap-2 px-3 py-3 text-[13px] leading-snug ${status === 'error' ? 'text-text-main' : 'text-text-muted'}`}>
              {status === 'error' && <AlertTriangle size={15} className="text-danger shrink-0 mt-0.5" aria-hidden="true" />}
              {status === 'loading' && <Loader2 size={15} className="text-accent animate-spin shrink-0 mt-0.5" aria-hidden="true" />}
              {statusText}
            </p>
          )}
          <p className="px-3 py-1.5 border-t border-border text-[11px] text-text-muted">{t('start.attribution')}</p>
        </div>
      )}
    </div>
  )
}

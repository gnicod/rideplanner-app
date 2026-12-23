import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouteStore } from '../../store/route-store'
import { Eye, X, ExternalLink, MapPin, AlertTriangle, Maximize2, Minimize2 } from 'lucide-react'

const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? ''

declare global {
  interface Window {
    google: any
    __mapsApiReady: () => void
    __mapsApiLoading: boolean
    __mapsApiCallbacks: Array<() => void>
    __mapsApiError: boolean
  }
}

function loadMapsApi(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.__mapsApiError) { reject(new Error('Maps API failed')); return }
    if (window.google?.maps?.StreetViewPanorama) { resolve(); return }
    if (!window.__mapsApiCallbacks) window.__mapsApiCallbacks = []
    window.__mapsApiCallbacks.push(resolve)
    if (!window.__mapsApiLoading) {
      window.__mapsApiLoading = true
      window.__mapsApiReady = () => {
        window.__mapsApiCallbacks?.forEach((cb) => cb())
        window.__mapsApiCallbacks = []
      }
      const s = document.createElement('script')
      s.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_MAPS_API_KEY}&callback=__mapsApiReady`
      s.async = true
      s.defer = true
      s.onerror = () => {
        window.__mapsApiError = true
        window.__mapsApiLoading = false
        window.__mapsApiCallbacks?.forEach((_, __, arr) => arr.splice(0))
        reject(new Error('Failed to load Google Maps script'))
      }
      document.head.appendChild(s)
    }
  })
}

export function StreetSidePanel() {
  const streetViewPosition = useRouteStore((s) => s.streetViewPosition)
  const setStreetViewPosition = useRouteStore((s) => s.setStreetViewPosition)
  const toggleStreetView = useRouteStore((s) => s.toggleStreetView)
  const isStreetViewExpanded = useRouteStore((s) => s.isStreetViewExpanded)
  const toggleStreetViewExpanded = useRouteStore((s) => s.toggleStreetViewExpanded)

  const containerRef = useRef<HTMLDivElement>(null)
  const panoramaRef = useRef<any>(null)
  const [mapsError, setMapsError] = useState(false)

  // Detect Google Maps auth failure (billing/key issues)
  useEffect(() => {
    const prev = (window as any).gm_authFailure
    ;(window as any).gm_authFailure = () => {
      setMapsError(true)
      prev?.()
    }
    return () => { (window as any).gm_authFailure = prev }
  }, [])
  // Prevents position_changed (fired after our own setPosition) from looping back
  const externalUpdateRef = useRef(false)
  const pendingHeadingRef = useRef<number | undefined>(undefined)

  const initOrUpdate = useCallback(
    (pos: { lat: number; lng: number; heading?: number }) => {
      if (!containerRef.current || !window.google?.maps) return

      if (!panoramaRef.current) {
        pendingHeadingRef.current = pos.heading
        panoramaRef.current = new window.google.maps.StreetViewPanorama(containerRef.current, {
          position: { lat: pos.lat, lng: pos.lng },
          pov: { heading: pos.heading ?? 0, pitch: 0 },
          zoom: 1,
          addressControl: false,
          fullscreenControl: false,
          motionTrackingControl: false,
        })

        // Apply heading after panorama loads — setPosition/constructor are async
        panoramaRef.current.addListener('pano_changed', () => {
          if (pendingHeadingRef.current !== undefined) {
            panoramaRef.current?.setPov({ heading: pendingHeadingRef.current, pitch: 0 })
            pendingHeadingRef.current = undefined
          }
        })

        panoramaRef.current.addListener('position_changed', () => {
          if (externalUpdateRef.current) return
          const p = panoramaRef.current?.getPosition()
          if (p) setStreetViewPosition({ lat: p.lat(), lng: p.lng() })
        })
      } else {
        externalUpdateRef.current = true
        pendingHeadingRef.current = pos.heading
        panoramaRef.current.setPosition({ lat: pos.lat, lng: pos.lng })
        setTimeout(() => { externalUpdateRef.current = false }, 600)
      }
    },
    [setStreetViewPosition],
  )

  useEffect(() => {
    if (!streetViewPosition || !GOOGLE_MAPS_API_KEY) return
    if (window.google?.maps?.StreetViewPanorama) {
      initOrUpdate(streetViewPosition)
    } else {
      loadMapsApi()
        .then(() => initOrUpdate(streetViewPosition))
        .catch(() => setMapsError(true))
    }
  }, [streetViewPosition, initOrUpdate])

  // Destroy panorama on unmount
  useEffect(() => {
    return () => { panoramaRef.current = null }
  }, [])

  const mapsUrl = streetViewPosition
    ? `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${streetViewPosition.lat},${streetViewPosition.lng}`
    : null

  return (
    <div className={`flex flex-col bg-bg-card ${isStreetViewExpanded ? 'flex-1 min-h-0' : 'w-full sm:w-[420px] sm:shrink-0 border-t sm:border-t-0 sm:border-l border-border'}`}>
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-border bg-bg-main shrink-0">
        <h3 className="text-xs font-bold flex items-center gap-2">
          <div className="p-1 bg-accent-soft rounded">
            <Eye size={13} className="text-accent" />
          </div>
          Street View
        </h3>
        <div className="flex items-center gap-3">
          {mapsUrl && (
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-label font-medium text-accent hover:text-accent/70 transition-colors"
            >
              Open in Maps
              <ExternalLink size={11} />
            </a>
          )}
          <button
            className="p-1 bg-bg-card border border-border rounded-lg transition-all text-text-muted hover:text-accent hover:border-accent/40"
            onClick={toggleStreetViewExpanded}
            title={isStreetViewExpanded ? 'Shrink Street View' : 'Expand Street View'}
          >
            {isStreetViewExpanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
          <button
            className="p-1 bg-bg-card border border-border rounded-lg transition-all text-text-muted hover:text-danger hover:border-danger/40"
            onClick={toggleStreetView}
            title="Close Street View"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Panorama container — always mounted so Google Maps can own the DOM node */}
      <div className="flex-1 relative overflow-hidden">
        <div ref={containerRef} className="w-full h-full" />

        {/* Overlay when no position yet */}
        {!streetViewPosition && (
          <div className="absolute inset-0 flex items-center justify-center bg-bg-main text-text-muted text-xs pointer-events-none">
            Click on the route to open Street View
          </div>
        )}

        {/* Maps failed to load */}
        {mapsError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 bg-bg-main">
            <AlertTriangle size={28} className="text-warning" />
            <p className="text-xs text-text-muted text-center">Google Maps failed to load. The API key may need to be configured in Google Cloud Console.</p>
            {mapsUrl && (
              <a href={mapsUrl} target="_blank" rel="noopener noreferrer"
                className="flex items-center gap-2 px-4 py-2 bg-accent text-accent-foreground rounded-xl text-sm font-bold shadow-lg hover:bg-accent-hover transition-all">
                <ExternalLink size={14} />
                Open in Google Maps
              </a>
            )}
          </div>
        )}

        {/* Fallback when no API key */}
        {!GOOGLE_MAPS_API_KEY && streetViewPosition && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 bg-bg-main">
            <div className="flex items-center gap-2 text-text-muted text-xs">
              <MapPin size={14} className="text-accent" />
              <span className="font-mono">
                {streetViewPosition.lat.toFixed(5)}, {streetViewPosition.lng.toFixed(5)}
              </span>
            </div>
            <a
              href={mapsUrl!}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-5 py-2.5 bg-accent text-accent-foreground rounded-xl text-sm font-bold shadow-lg shadow-accent/25 hover:bg-accent-hover transition-all"
            >
              <ExternalLink size={15} />
              Open Street View
            </a>
          </div>
        )}
      </div>
    </div>
  )
}

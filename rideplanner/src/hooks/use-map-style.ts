import { useEffect, useState } from 'react'
import type { StyleSpecification } from 'maplibre-gl'
import type { MapStyleKey } from '../types'
import { cachedMapStyle, loadMapStyle } from '../lib/map-styles'

type Resolved = StyleSpecification | string

/**
 * The MapLibre style for a map style key. Vector styles need their base JSON fetched once;
 * until the new one is ready the map keeps the previous style (undefined only on first load)
 */
export function useMapStyle(key: MapStyleKey): Resolved | undefined {
  const [style, setStyle] = useState<Resolved | undefined>(() => cachedMapStyle(key))

  useEffect(() => {
    let live = true
    loadMapStyle(key).then((next) => {
      if (live) setStyle((prev) => (prev === next ? prev : next))
    })
    return () => { live = false }
  }, [key])

  return style
}

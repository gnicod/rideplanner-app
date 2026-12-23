
interface ElevationPoint {
  lat: number
  lng: number
  elevation: number
  distance: number
}

export interface GpxWaypoint {
  lat: number
  lng: number
  name: string
  category?: string
  note?: string
}

export class GpxWriter {
  createGpx(elevationData: ElevationPoint[], name: string, waypoints: GpxWaypoint[] = [], includeElevation = true): string {
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    const now = new Date().toISOString()

    const trkpts = elevationData
      .map(
        (p) =>
          `    <trkpt lat="${p.lat.toFixed(7)}" lon="${p.lng.toFixed(7)}">${includeElevation ? '<ele>' + p.elevation.toFixed(1) + '</ele>' : ''}</trkpt>`,
      )
      .join('\n')

    // GPX 1.1 order: wpt comes after metadata and before trk; inside wpt, name < desc < type
    const wpts = waypoints
      .filter((w) => Number.isFinite(w.lat) && Number.isFinite(w.lng))
      .map((w) => {
        const desc = w.note?.trim() ? `<desc>${esc(w.note.trim())}</desc>` : ''
        const type = w.category ? `<type>${esc(w.category)}</type>` : ''
        return `  <wpt lat="${w.lat.toFixed(7)}" lon="${w.lng.toFixed(7)}"><name>${esc(w.name || 'POI')}</name>${desc}${type}</wpt>\n`
      })
      .join('')

    return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="RidePlanner" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${esc(name)}</name><time>${now}</time></metadata>
${wpts}  <trk>
    <name>${esc(name)}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`
  }
}

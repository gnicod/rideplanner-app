import { useTranslation } from 'react-i18next'
import { ClipboardCopy, MapPin } from 'lucide-react'
import type { POI } from '../../types'
import { useRouteStore } from '../../store/route-store'
import { coordsText, googleMapsUrl, mapsHref, platformFrom, pointCoords } from '../../lib/meeting-point'
import { QrCode } from './QrCode'

// 44 px on touch screens, compact with a mouse (the sheet is dense)
const ACTION = 'min-h-11 pointer-fine:min-h-6 px-2 inline-flex items-center gap-1 rounded-lg border border-ink/25 font-sans text-[7.5pt] font-medium hover:bg-ink/5 print:hidden'

function devicePlatform() {
  if (typeof window === 'undefined') return 'desktop' as const
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false
  return platformFrom(navigator.userAgent, coarse, navigator.maxTouchPoints ?? 0)
}

/**
 * A feed or meeting point's place, under its note: "lat, lon" to 5 decimals with Copy and
 * Open in Maps on screen. Works the same for the owner, on /team and on a read-only share
 * link: it only reads the point. Without coordinates: "Set point on map"
 */
export function MeetingPoint({ poi, actionsRow = false }: { poi: Pick<POI, 'lat' | 'lng' | 'name' | 'note'>; actionsRow?: boolean }) {
  const { t } = useTranslation()
  const addToast = useRouteStore((s) => s.addToast)
  const p = pointCoords(poi)
  if (!p) {
    return <span data-testid="meeting-point-missing" className="block mt-0.5 italic text-ink/75">{t('meetPoint.setOnMap')}</span>
  }
  const text = coordsText(p)
  const name = poi.note || poi.name
  const platform = devicePlatform()
  const href = mapsHref(p, platform)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      addToast(t('meetPoint.copied', { coords: text }), 'success')
    } catch {
      addToast(t('meetPoint.copyError'), 'error')
    }
  }
  return (
    <span data-testid="meeting-point" className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
      {/* actionsRow: the coordinates on their own line, Copy and Open in Maps together below
          (side by side where they fit), so a table's rows line up */}
      <span data-testid="meeting-point-coords" className={`font-display text-[8.5pt] tabular-nums select-all ${actionsRow ? 'basis-full' : ''}`}>{text}</span>
      <button type="button" data-testid="meeting-point-copy" onClick={() => void copy()} className={ACTION} aria-label={t('meetPoint.copyLabel', { name })}>
        <ClipboardCopy size={11} aria-hidden="true" />
        {t('meetPoint.copy')}
      </button>
      <a
        data-testid="meeting-point-maps"
        href={href}
        // geo: hands off to the phone's maps app; https links open beside the roadbook
        {...(platform === 'android' ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
        className={`${ACTION} no-underline text-ink`}
        aria-label={t('meetPoint.openMapsLabel', { name })}
      >
        <MapPin size={11} aria-hidden="true" />
        {t('meetPoint.openMaps')}
      </a>
    </span>
  )
}

/** The point's 22 mm QR code (Google Maps link), printed beside the note. Paper only */
export function MeetingQr({ poi }: { poi: Pick<POI, 'lat' | 'lng' | 'name' | 'note'> }) {
  const { t } = useTranslation()
  const p = pointCoords(poi)
  if (!p) return null
  return (
    <QrCode
      value={googleMapsUrl(p)}
      label={t('meetPoint.qrLabel', { name: poi.note || poi.name })}
      className="hidden print:block float-right ml-2 mb-0.5 w-[22mm] h-[22mm]"
    />
  )
}

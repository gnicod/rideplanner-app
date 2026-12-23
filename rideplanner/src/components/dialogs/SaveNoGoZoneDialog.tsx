import { useState } from 'react'
import { useRouteStore } from '../../store/route-store'
import { apiClient } from '../../services/api-client'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { RoutingProfile, NoGoZone } from '../../types'

const PROFILES: RoutingProfile[] = ['cycling', 'road', 'gravel', 'mtb', 'foot']

function computeCircle(coords: [number, number][]): { centerLng: number; centerLat: number; radiusMeters: number } {
  const centerLng = coords.reduce((s, c) => s + c[0], 0) / coords.length
  const centerLat = coords.reduce((s, c) => s + c[1], 0) / coords.length
  const R = 6371000
  const radiusMeters = Math.max(...coords.map((c) => {
    const dLat = (c[1] - centerLat) * Math.PI / 180
    const dLng = (c[0] - centerLng) * Math.PI / 180
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(centerLat * Math.PI / 180) * Math.cos(c[1] * Math.PI / 180) * Math.sin(dLng / 2) ** 2
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  })) * 1.1
  return { centerLng, centerLat, radiusMeters }
}

export function SaveNoGoZoneDialog() {
  const { t } = useTranslation()
  const showDialog = useRouteStore((s) => s.showSaveNoGoDialog)
  const pendingVertices = useRouteStore((s) => s.pendingNoGoVertices)
  const routingProfile = useRouteStore((s) => s.routingProfile)
  const cancelDrawingNoGo = useRouteStore((s) => s.cancelDrawingNoGo)
  const addNoGoZone = useRouteStore((s) => s.addNoGoZone)
  const addToast = useRouteStore((s) => s.addToast)

  const [name, setName] = useState('')
  const [profile, setProfile] = useState<RoutingProfile>(routingProfile)
  const [saving, setSaving] = useState(false)

  if (!showDialog || pendingVertices.length < 3) return null

  const ring = [...pendingVertices, pendingVertices[0]]
  const geometry = { type: 'Polygon' as const, coordinates: [ring] }
  const circle = computeCircle(pendingVertices)

  const handleSave = async () => {
    setSaving(true)
    try {
      const saved = await apiClient.createNoGoZone({
        name: name.trim() || undefined,
        profile,
        coordinates: pendingVertices,
      })
      addNoGoZone({ ...saved, geometry })
      addToast(t('zones.saved'), 'success')
      cancelDrawingNoGo()
      setName('')
    } catch {
      addToast(t('zones.saveError'), 'error')
    } finally {
      setSaving(false)
    }
  }

  const handleUseOnce = () => {
    const zone: NoGoZone = {
      id: `session-${Date.now()}`,
      name: name.trim() || t('zones.sessionZone'),
      profile,
      geometry,
      ...circle,
      createdAt: new Date().toISOString(),
      sessionOnly: true,
    }
    addNoGoZone(zone)
    addToast(t('zones.addedSession'), 'info')
    cancelDrawingNoGo()
    setName('')
  }

  const handleCancel = () => {
    cancelDrawingNoGo()
    setName('')
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-scrim/45" onClick={handleCancel} />
      <div className="relative bg-bg-card border border-border rounded-xl shadow-2xl w-full max-w-sm p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-text-main">{t('zones.dialogTitle')}</h2>
          <button onClick={handleCancel} className="text-text-muted hover:text-text-main">
            <X size={18} />
          </button>
        </div>

        <div className="flex flex-col gap-3">
          <div>
            <label className="text-xs text-text-muted mb-1 block">{t('zones.name')}</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('zones.namePlaceholder')}
              className="w-full px-3 py-2 rounded-lg border border-border bg-bg-main text-text-main text-sm focus:outline-none focus:ring-2 focus:ring-accent/50"
            />
          </div>

          <div>
            <label className="text-xs text-text-muted mb-1 block">{t('zones.profile')}</label>
            <select
              value={profile}
              onChange={(e) => setProfile(e.target.value as RoutingProfile)}
              className="w-full px-3 py-2 rounded-lg border border-border bg-bg-main text-text-main text-sm focus:outline-none focus:ring-2 focus:ring-accent/50"
            >
              {PROFILES.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
        </div>

        <p className="text-xs text-text-muted">
          {t('zones.vertexCount', { count: pendingVertices.length })}
        </p>

        <div className="flex gap-2">
          <button
            onClick={handleUseOnce}
            className="flex-1 px-3 py-2 rounded-lg border border-border text-text-muted text-sm hover:bg-bg-sunken transition-colors"
          >
            {t('zones.useOnce')}
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex-1 px-3 py-2 rounded-lg bg-accent text-accent-foreground text-sm font-medium hover:bg-accent-hover disabled:opacity-50 transition-colors"
          >
            {saving ? t('zones.saving') : t('zones.save')}
          </button>
        </div>
      </div>
    </div>
  )
}

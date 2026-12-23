import { useEffect, useState } from 'react'
import { useRouteStore } from '../../store/route-store'
import { apiClient } from '../../services/api-client'
import { Trash2, Save } from 'lucide-react'
import { useTranslation } from 'react-i18next'

interface ZoneMenuState {
  x: number
  y: number
  zoneId: string
  sessionOnly: boolean
}

export function ZoneContextMenu() {
  const [menu, setMenu] = useState<ZoneMenuState | null>(null)
  const [saving, setSaving] = useState(false)
  const noGoZones = useRouteStore((s) => s.noGoZones)
  const removeNoGoZone = useRouteStore((s) => s.removeNoGoZone)
  const addNoGoZone = useRouteStore((s) => s.addNoGoZone)
  const addToast = useRouteStore((s) => s.addToast)
  const routingProfile = useRouteStore((s) => s.routingProfile)
  const { t } = useTranslation()

  useEffect(() => {
    ;(window as any).__setZoneContextMenu = setMenu
    return () => { delete (window as any).__setZoneContextMenu }
  }, [])

  useEffect(() => {
    const close = () => setMenu(null)
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [])

  if (!menu) return null

  const zone = noGoZones.find((z) => z.id === menu.zoneId)

  const handleRemove = () => {
    setMenu(null)
    if (menu.zoneId) removeNoGoZone(menu.zoneId)
    addToast(t('zones.deleted'), 'info')
  }

  const handleSave = async () => {
    if (!zone) return
    setSaving(true)
    try {
      const coords = zone.geometry.coordinates[0].slice(0, -1) as [number, number][]
      const saved = await apiClient.createNoGoZone({
        name: zone.name,
        profile: zone.profile || routingProfile,
        coordinates: coords,
      })
      removeNoGoZone(zone.id)
      addNoGoZone({ ...saved, geometry: zone.geometry })
      addToast(t('zones.saved'), 'success')
      setMenu(null)
    } catch {
      addToast(t('zones.saveError'), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="absolute z-[1000] bg-bg-card/90 backdrop-blur-xl border border-border rounded-2xl shadow-2xl p-1.5 min-w-[180px] animate-in fade-in zoom-in-95 duration-200"
      style={{ left: menu.x, top: menu.y }}
      onClick={(e) => e.stopPropagation()}
    >
      {menu.sessionOnly && (
        <button
          className="flex items-center gap-3 w-full px-4 py-3 text-sm font-semibold text-text-main rounded-xl hover:bg-bg-sunken transition-colors text-left group disabled:opacity-50"
          onClick={handleSave}
          disabled={saving}
        >
          <Save size={16} className="text-success group-hover:scale-110 transition-transform" />
          {saving ? t('zones.saving') : t('zones.save')}
        </button>
      )}
      <button
        className="flex items-center gap-3 w-full px-4 py-3 text-sm font-semibold text-danger rounded-xl hover:bg-danger/10 transition-colors text-left group"
        onClick={handleRemove}
      >
        <Trash2 size={16} className="group-hover:scale-110 transition-transform" />
        {t('zones.delete')}
      </button>
    </div>
  )
}

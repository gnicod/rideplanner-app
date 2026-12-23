import { useEffect, useRef, useState } from 'react'
import { useRouteStore } from '../../store/route-store'
import { apiClient } from '../../services/api-client'
import { useAuth } from '../../hooks/use-auth'
import { Trash2, PenLine, Ban, Pencil, Check, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { NoGoZone, RoutingProfile } from '../../types'

const ROW_ACTION = 'shrink-0 w-11 h-11 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center transition-colors'

export function ZonesPanel() {
  const { t } = useTranslation()
  const { isAuthenticated } = useAuth()
  const noGoZones = useRouteStore((s) => s.noGoZones)
  const setNoGoZones = useRouteStore((s) => s.setNoGoZones)
  const removeNoGoZone = useRouteStore((s) => s.removeNoGoZone)
  const updateNoGoZone = useRouteStore((s) => s.updateNoGoZone)
  const addToast = useRouteStore((s) => s.addToast)
  const startDrawingNoGo = useRouteStore((s) => s.startDrawingNoGo)
  const isDrawing = useRouteStore((s) => s.isDrawingNoGo)
  const cancelDrawingNoGo = useRouteStore((s) => s.cancelDrawingNoGo)
  const setHoveredZoneId = useRouteStore((s) => s.setHoveredZoneId)

  useEffect(() => {
    if (!isAuthenticated) return
    apiClient.listNoGoZones().then((zones) => {
      const sessionZones = useRouteStore.getState().noGoZones.filter((z) => z.sessionOnly)
      setNoGoZones([...zones, ...sessionZones])
    }).catch(() => {})
  }, [isAuthenticated, setNoGoZones])

  const handleDelete = async (id: string, sessionOnly?: boolean) => {
    if (sessionOnly) { removeNoGoZone(id); return }
    try {
      await apiClient.deleteNoGoZone(id)
      removeNoGoZone(id)
      addToast(t('zones.deleted'), 'success')
    } catch {
      addToast(t('zones.deleteError'), 'error')
    }
  }

  const handleRename = async (zone: NoGoZone, newName: string) => {
    const trimmed = newName.trim()
    if (trimmed === (zone.name || '')) return
    if (zone.sessionOnly) { updateNoGoZone(zone.id, { name: trimmed || undefined }); return }
    try {
      await apiClient.updateNoGoZone(zone.id, { name: trimmed || undefined })
      updateNoGoZone(zone.id, { name: trimmed || undefined })
    } catch {
      addToast(t('zones.renameError'), 'error')
    }
  }

  const savedZones = noGoZones.filter((z) => !z.sessionOnly)
  const sessionZones = noGoZones.filter((z) => z.sessionOnly)

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="px-4 pt-4 pb-3 border-b border-border shrink-0">
        <p className="text-label font-medium text-text-muted mb-1">
          {t('zones.subtitle')}
        </p>
        <h2 className="font-display text-[22px] font-semibold leading-none text-text-main">
          {t('zones.title')}
        </h2>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar px-3 py-3 flex flex-col gap-4">
        {/* Draw button */}
        <button
          onClick={isDrawing ? cancelDrawingNoGo : startDrawingNoGo}
          className={`w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-[13px] font-semibold transition-all ${
            isDrawing
              ? 'bg-danger/10 text-danger border border-danger/30 hover:bg-danger/20'
              : 'bg-accent/10 text-accent border border-accent/25 hover:bg-accent/20'
          }`}
        >
          {isDrawing ? <><Ban size={14} />{t('zones.cancelDraw')}</> : <><PenLine size={14} />{t('zones.startDraw')}</>}
        </button>

        {isDrawing && (
          <div className="rounded-xl bg-warning/10 border border-warning/30 px-3 py-2.5 text-[11.5px] text-text-main leading-relaxed">
            {t('zones.drawHint')}
          </div>
        )}

        {sessionZones.length > 0 && (
          <div>
            <p className="text-label font-medium text-text-muted px-1 mb-2">
              {t('zones.sessionZones')}
            </p>
            <div className="flex flex-col gap-1.5">
              {sessionZones.map((z) => (
                <ZoneRow key={z.id} zone={z} onDelete={handleDelete} onRename={handleRename}
                  onHover={(id) => { setHoveredZoneId(id); if (id) (window as any).__mapFlyTo?.([z.centerLng, z.centerLat], 14) }} />
              ))}
            </div>
          </div>
        )}

        {isAuthenticated && (
          <div>
            <p className="text-label font-medium text-text-muted px-1 mb-2">
              {t('zones.savedZones')}
            </p>
            {savedZones.length === 0 ? (
              <p className="text-[11.5px] text-text-muted px-1">{t('zones.noSaved')}</p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {savedZones.map((z) => (
                  <ZoneRow key={z.id} zone={z} onDelete={handleDelete} onRename={handleRename}
                    onHover={(id) => { setHoveredZoneId(id); if (id) (window as any).__mapFlyTo?.([z.centerLng, z.centerLat], 14) }} />
                ))}
              </div>
            )}
          </div>
        )}

        {!isAuthenticated && noGoZones.length === 0 && (
          <p className="text-[11.5px] text-text-muted text-center px-2 pt-4">{t('zones.loginToSave')}</p>
        )}
      </div>
    </div>
  )
}

function ZoneRow({ zone, onDelete, onRename, onHover }: {
  zone: NoGoZone
  onDelete: (id: string, sessionOnly?: boolean) => void
  onRename: (zone: NoGoZone, name: string) => void
  onHover: (id: string | null) => void
}) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  const [editValue, setEditValue] = useState(zone.name || '')
  const inputRef = useRef<HTMLInputElement>(null)

  const startEdit = () => { setEditValue(zone.name || ''); setEditing(true); setTimeout(() => inputRef.current?.focus(), 0) }
  const commitEdit = () => { setEditing(false); onRename(zone, editValue) }
  const cancelEdit = () => { setEditing(false); setEditValue(zone.name || '') }

  const PROFILE_COLORS: Record<string, string> = {
    road: 'bg-bg-sunken text-text-muted',
    cycling: 'bg-bg-sunken text-text-muted',
    gravel: 'bg-bg-sunken text-text-muted',
    mtb: 'bg-bg-sunken text-text-muted',
    foot: 'bg-bg-sunken text-text-muted',
  }
  const profileColor = PROFILE_COLORS[zone.profile as RoutingProfile] || PROFILE_COLORS.cycling

  return (
    <div
      className="flex items-center gap-2 py-1 pl-2.5 pr-1 rounded-xl border border-border bg-bg-card hover:bg-bg-main transition-colors"
      onMouseEnter={() => onHover(zone.id)}
      onMouseLeave={() => onHover(null)}
    >
      <div className={`w-1 h-7 rounded-full shrink-0 ${zone.sessionOnly ? 'bg-warning' : 'bg-danger'}`} />

      <div className="flex-1 min-w-0">
        {editing ? (
          <div className="flex items-center gap-1">
            <input
              ref={inputRef}
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') commitEdit(); if (e.key === 'Escape') cancelEdit() }}
              className="flex-1 min-w-0 text-[12px] bg-bg-main border border-accent/50 rounded px-1.5 py-0.5 text-text-main focus:outline-none focus:ring-1 focus:ring-accent/40"
            />
            <button onClick={commitEdit} className={`${ROW_ACTION} text-success hover:bg-success/10`} title={t('zones.confirmRename')} aria-label={t('zones.confirmRename')}><Check size={15} /></button>
            <button onClick={cancelEdit} className={`${ROW_ACTION} text-text-muted hover:bg-bg-main`} title={t('zones.cancelRename')} aria-label={t('zones.cancelRename')}><X size={15} /></button>
          </div>
        ) : (
          <p className="text-[12.5px] font-medium text-text-main truncate">{zone.name || t('zones.unnamed')}</p>
        )}
        <span className={`text-label px-1.5 py-0.5 rounded font-semibold capitalize ${profileColor}`}>
          {zone.profile}
        </span>
      </div>

      {/* Always visible (no hover on phones): 44px on touch, 36px with a mouse */}
      {!editing && (
        <div className="flex items-center shrink-0">
          <button
            onClick={startEdit}
            className={`${ROW_ACTION} text-text-muted hover:text-accent hover:bg-accent/10`}
            title={t('zones.rename')}
            aria-label={`${t('zones.rename')}: ${zone.name || t('zones.unnamed')}`}
          >
            <Pencil size={14} />
          </button>
          <button
            onClick={() => onDelete(zone.id, zone.sessionOnly)}
            className={`${ROW_ACTION} text-text-muted hover:text-danger hover:bg-danger/10`}
            title={t('zones.delete')}
            aria-label={`${t('zones.delete')}: ${zone.name || t('zones.unnamed')}`}
          >
            <Trash2 size={14} />
          </button>
        </div>
      )}
    </div>
  )
}

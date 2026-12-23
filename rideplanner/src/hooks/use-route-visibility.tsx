import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Globe, Lock } from 'lucide-react'
import { useRouteStore } from '../store/route-store'
import { apiClient } from '../services/api-client'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'

export type SavedRouteItem = ReturnType<typeof useRouteStore.getState>['userRoutes'][number]
export type Visibility = 'private' | 'link' | 'public'

export const linkCount = (r: SavedRouteItem) => r.activeLinks ?? 0
export const visibilityOf = (r: SavedRouteItem): Visibility => (r.isPublic ? 'public' : linkCount(r) > 0 ? 'link' : 'private')

/** Read the latest list, not the render's: several awaits can sit between click and patch */
export function patchRoute(id: string, patch: Partial<SavedRouteItem>) {
  const { userRoutes, setUserRoutes } = useRouteStore.getState()
  setUserRoutes(userRoutes.map((r) => (r.id === id ? { ...r, ...patch } : r)))
}

/**
 * Private / Link / Public for a saved route, shared by the My routes cards and the Export
 * and share dialog. Private: not public, no live link. Link: at least one live link.
 * Public: listed in Explore. Going Private revokes every link and going Public asks
 * first; `onLinkReady` runs once the route has a live link (open the links list)
 */
export function useRouteVisibility(onLinkReady: (route: SavedRouteItem) => void) {
  const { t } = useTranslation()
  const addToast = useRouteStore((s) => s.addToast)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirmPublicFor, setConfirmPublicFor] = useState<SavedRouteItem | null>(null)
  const [confirmPrivateFor, setConfirmPrivateFor] = useState<SavedRouteItem | null>(null)

  const applyVisibility = async (route: SavedRouteItem, target: Visibility) => {
    setBusyId(route.id)
    try {
      if (target === 'public') {
        await apiClient.updateRoute(route.id, { isPublic: true })
        patchRoute(route.id, { isPublic: true })
        addToast(t('routes.madePublic'), 'success')
        return
      }
      if (route.isPublic) {
        await apiClient.updateRoute(route.id, { isPublic: false })
        patchRoute(route.id, { isPublic: false })
      }
      if (target === 'private') {
        if (linkCount(route) > 0) {
          await apiClient.revokeAllShareLinks(route.id)
          patchRoute(route.id, { activeLinks: 0, unopenedLinks: 0 })
        }
        addToast(t('routes.madePrivate'), 'success')
        return
      }
      // Link: keep live links (a link already sent keeps working); none yet, create one
      if (linkCount(route) === 0) {
        await apiClient.createShareLink(route.id, { label: t('share.defaultLabel') })
        patchRoute(route.id, { activeLinks: 1, unopenedLinks: 1 })
      }
      onLinkReady(route)
    } catch {
      addToast(t(target === 'link' ? 'share.createError' : 'routes.updateError'), 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handleVisibility = (route: SavedRouteItem, target: Visibility) => {
    if (busyId) return
    const current = visibilityOf(route)
    if (target === current) {
      if (target === 'link') onLinkReady(route)
      return
    }
    if (target === 'public') {
      setConfirmPublicFor(route)
      return
    }
    if (target === 'private' && linkCount(route) > 0) {
      setConfirmPrivateFor(route)
      return
    }
    applyVisibility(route, target)
  }

  const confirmDialogs = (
    <>
      {confirmPublicFor && (
        <ConfirmDialog
          icon={<Globe size={17} className="text-accent" />}
          title={t('routes.confirmPublicTitle')}
          body={t('routes.confirmPublicBody')}
          detail={confirmPublicFor.name}
          confirmLabel={t('routes.confirmPublicOk')}
          cancelLabel={t('routes.cancel')}
          onCancel={() => setConfirmPublicFor(null)}
          onConfirm={() => { const r = confirmPublicFor; setConfirmPublicFor(null); applyVisibility(r, 'public') }}
        />
      )}
      {confirmPrivateFor && (
        <ConfirmDialog
          tone="danger"
          icon={<Lock size={17} className="text-danger" />}
          title={t('routes.confirmPrivateTitle')}
          body={t('routes.confirmPrivateBody', { count: linkCount(confirmPrivateFor) })}
          detail={confirmPrivateFor.name}
          confirmLabel={t('routes.confirmPrivateOk')}
          cancelLabel={t('routes.cancel')}
          onCancel={() => setConfirmPrivateFor(null)}
          onConfirm={() => { const r = confirmPrivateFor; setConfirmPrivateFor(null); applyVisibility(r, 'private') }}
        />
      )}
    </>
  )

  return { busyId, handleVisibility, confirmDialogs, confirming: !!(confirmPublicFor || confirmPrivateFor) }
}

import type { POI } from '../types'
import { apiClient } from './api-client'
import { useRouteStore } from '../store/route-store'
import i18n from '../i18n'

/**
 * Save a route's POIs and tell the rider when it fails. Autosave runs on every POI
 * change, so a failing backend would stack one toast per edit: only one copy of the
 * error is shown at a time. Resolves to false on failure, never throws
 */
export async function savePoisWithFeedback(routeId: string, pois: POI[]): Promise<boolean> {
  try {
    await apiClient.savePois(routeId, pois)
    return true
  } catch (err) {
    console.error('Failed to save POIs', err)
    const message = i18n.t('pois.saveFailed')
    const { toasts, addToast } = useRouteStore.getState()
    if (!toasts.some((t) => t.message === message)) addToast(message, 'error')
    return false
  }
}

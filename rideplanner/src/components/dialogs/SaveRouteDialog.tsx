import { useEffect, useState } from 'react'
import { X, Save } from 'lucide-react'
import { useRouteStore } from '../../store/route-store'
import { apiClient } from '../../services/api-client'
import { savePoisWithFeedback } from '../../services/save-pois'
import { stagesToSave } from '../../lib/stages'
import { useTranslation } from 'react-i18next'
import { routeNameNow } from '../../hooks/use-route-name'
import { useCheckStore } from '../../store/check-store'
import { heightsToSave } from '../../lib/saved-route'

interface SaveRouteDialogProps {
  onClose: () => void
}

export function SaveRouteDialog({ onClose }: SaveRouteDialogProps) {
  // The route's name on screen ("Annecy loop 71 km"), ready to keep or change
  const [name, setName] = useState(() => routeNameNow())
  const [description, setDescription] = useState('')
  const [isPublic, setIsPublic] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const { t } = useTranslation()

  const { routeCoords, elevationData, routingProvider, routingProfile, selectedPois, addToast, setSavedRouteId, setIsRouteModified, userRoutes, setUserRoutes } =
    useRouteStore()

  const VALID_PROVIDERS = ['brouter', 'osrm', 'valhalla']
  const VALID_PROFILES = ['cycling', 'road', 'gravel', 'mtb', 'foot']

  const handleSave = async () => {
    if (!name.trim()) {
      addToast(t('save.errorNoName'), 'error')
      return
    }

    if (routeCoords.length < 2) {
      addToast(t('save.errorNoRoute'), 'error')
      return
    }

    setIsSaving(true)

    try {
      // Add elevation to coordinates if not present
      const coordinates: [number, number, number][] = routeCoords.map((coord, i) => {
        const elevation = elevationData[i]?.elevation || 0
        return [coord[0], coord[1], elevation]
      })

      const totalDistance = elevationData[elevationData.length - 1]?.distance || 0

      const safeProvider = VALID_PROVIDERS.includes(routingProvider) ? routingProvider : 'brouter'
      const safeProfile = VALID_PROFILES.includes(routingProfile) ? routingProfile : 'road'

      const route = await apiClient.createRoute({
        name: name.trim(),
        description: description.trim() || undefined,
        coordinates,
        elevationData,
        totalDistance,
        provider: safeProvider as typeof routingProvider,
        profile: safeProfile as typeof routingProfile,
        isPublic,
        // The days travel with the route (splits past the end of an edited route are dropped)
        stages: stagesToSave(useRouteStore.getState().stages, totalDistance),
        // A file's line keeps where its heights came from, and a checked one its check (R40 C)
        ...heightsToSave(useRouteStore.getState(), useCheckStore.getState().session),
      })

      const saved = route as any
      setSavedRouteId(saved.id)
      setIsRouteModified(false)
      if (selectedPois.length > 0) savePoisWithFeedback(saved.id, selectedPois)
      setUserRoutes([
        {
          id: saved.id,
          name: name.trim(),
          description: description.trim() || undefined,
          totalDistance: saved.totalDistance ?? totalDistance,
          provider: routingProvider,
          profile: routingProfile,
          isPublic,
          createdAt: saved.createdAt ?? new Date().toISOString(),
          updatedAt: saved.updatedAt ?? new Date().toISOString(),
        },
        ...userRoutes,
      ])
      addToast(t('save.success'), 'success')
      onClose()
    } catch (error) {
      console.error('Failed to save route:', error)
      addToast(t('save.error'), 'error')
    } finally {
      setIsSaving(false)
    }
  }

  // Escape closes, like the other modals; not while the save is in flight
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !isSaving) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, isSaving])

  return (
    <div className="fixed inset-0 bg-scrim/45 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div
        data-testid="save-route-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-route-dialog-title"
        className="bg-bg-card border border-border rounded-2xl shadow-2xl max-w-md w-full p-6"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 id="save-route-dialog-title" className="text-xl font-semibold text-text-main">{t('save.title')}</h2>
          <button
            onClick={onClose}
            aria-label={t('save.close')}
            className="p-1.5 hover:bg-bg-sunken rounded-lg transition-colors text-text-muted"
            disabled={isSaving}
          >
            <X size={20} />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label htmlFor="route-name" className="block text-sm font-medium text-text-main mb-1">
              {t('save.nameLabel')}
            </label>
            <input
              id="route-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 bg-bg-main border border-border rounded-xl text-text-main focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent"
              placeholder={t('save.namePlaceholder')}
              disabled={isSaving}
            />
          </div>

          <div>
            <label
              htmlFor="route-description"
              className="block text-sm font-medium text-text-main mb-1"
            >
              {t('save.descLabel')}
            </label>
            <textarea
              id="route-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 bg-bg-main border border-border rounded-xl text-text-main focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent"
              placeholder={t('save.descPlaceholder')}
              rows={3}
              disabled={isSaving}
            />
          </div>

          <div className="flex items-center">
            <input
              id="route-public"
              type="checkbox"
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
              className="w-4 h-4 border-border rounded focus:ring-2 focus:ring-accent/20 accent-accent"
              disabled={isSaving}
            />
            <label htmlFor="route-public" className="ml-2 text-sm text-text-main">
              {t('save.makePublic')}
            </label>
          </div>

          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="flex-1 px-4 py-2 bg-bg-main hover:bg-bg-card text-text-main border border-border rounded-xl transition-colors"
              disabled={isSaving}
            >
              {t('save.cancel')}
            </button>
            <button
              onClick={handleSave}
              className="flex-1 px-4 py-2 bg-accent hover:bg-accent-hover text-accent-foreground rounded-xl transition-colors flex items-center justify-center gap-2"
              disabled={isSaving}
            >
              <Save size={18} />
              {isSaving ? t('save.saving') : t('save.save')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

import { useState } from 'react'
import { useRouteStore } from '../../store/route-store'
import { fetchWindForRoute } from '../../services/wind'
import { riderFrom } from '../../lib/ride-time'
import { defaultDeparture } from '../../lib/ride-eta'
import { Wind, X, Loader } from 'lucide-react'
import { useTranslation } from 'react-i18next'

function toLocalDatetimeValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function WindDepartureDialog() {
  const showDialog = useRouteStore((s) => s.showWindDepartureDialog)
  // Mount the form only while open so it starts from the current departure each time
  if (!showDialog) return null
  return <WindDepartureForm />
}

function WindDepartureForm() {
  const { t } = useTranslation()
  const elevationData = useRouteStore((s) => s.elevationData)
  const currentUser = useRouteStore((s) => s.currentUser)
  const setShowWindDepartureDialog = useRouteStore((s) => s.setShowWindDepartureDialog)
  const setWindData = useRouteStore((s) => s.setWindData)
  const setIsLoadingWind = useRouteStore((s) => s.setIsLoadingWind)
  const addToast = useRouteStore((s) => s.addToast)
  const setDepartureTime = useRouteStore((s) => s.setDepartureTime)

  const [departureValue, setDepartureValue] = useState(() =>
    toLocalDatetimeValue(useRouteStore.getState().departureTime ?? defaultDeparture()),
  )
  const [loading, setLoading] = useState(false)

  const handleFetch = async () => {
    const departureTime = new Date(departureValue)
    if (isNaN(departureTime.getTime())) return
    // Shop hours use this departure even if the forecast fails
    setDepartureTime(departureTime)

    setLoading(true)
    setIsLoadingWind(true)
    try {
      const { rideEffort, ridePosition, stages } = useRouteStore.getState()
      const rider = riderFrom(currentUser, { effort: rideEffort, position: ridePosition })
      const data = await fetchWindForRoute(elevationData, departureTime, rider, stages)
      setWindData(data, elevationData, stages)
      setShowWindDepartureDialog(false)
    } catch {
      addToast(t('wind.error'), 'error')
    } finally {
      setLoading(false)
      setIsLoadingWind(false)
    }
  }

  const handleCancel = () => setShowWindDepartureDialog(false)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-scrim/45" onClick={handleCancel} />
      <div className="relative bg-bg-card border border-border rounded-xl shadow-2xl w-full max-w-sm p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="inline-flex w-[22px] h-[22px] rounded-md bg-info/10 text-info items-center justify-center">
              <Wind size={13} />
            </span>
            <h2 className="text-base font-semibold text-text-main">{t('wind.dialogTitle')}</h2>
          </div>
          <button onClick={handleCancel} className="text-text-muted hover:text-text-main">
            <X size={18} />
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs text-text-muted">{t('wind.departureLabel')}</label>
          <input
            type="datetime-local"
            value={departureValue}
            onChange={(e) => setDepartureValue(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-border bg-bg-main text-text-main text-sm focus:outline-none focus:ring-2 focus:ring-accent/40"
          />
        </div>

        <p className="text-xs text-text-muted leading-relaxed">
          Wind data is fetched from Open-Meteo for ~10 points along the route, matched to your estimated arrival time at each point.
        </p>

        <div className="flex gap-2">
          <button
            onClick={handleCancel}
            className="flex-1 px-3 py-2 rounded-lg border border-border text-text-muted text-sm hover:bg-bg-sunken transition-colors"
          >
            {t('wind.cancel')}
          </button>
          <button
            onClick={handleFetch}
            disabled={loading}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-accent text-accent-foreground text-sm font-medium hover:bg-accent-hover disabled:opacity-50 transition-colors"
          >
            {loading ? <><Loader size={13} className="animate-spin" /> {t('wind.loading')}</> : t('wind.fetch')}
          </button>
        </div>
      </div>
    </div>
  )
}

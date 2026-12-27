import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { TrendingUp } from 'lucide-react'
import { currentOwner, DEVICE } from '../../lib/access'
import type { RideRecord } from '../../lib/indoor/recorder'
import { rideFtp } from '../../lib/indoor/ride-ftp'
import { readGuestFtpW, writeGuestFtpW } from '../../lib/race/adaptive-ftp'
import { apiClient } from '../../services/api-client'
import { useRouteStore } from '../../store/route-store'

type Status = 'suggested' | 'saving' | 'saved' | 'local' | 'error' | 'dismissed'

export function FtpPrompt({ ride, race = false }: { ride: RideRecord; race?: boolean }) {
  const { t } = useTranslation()
  const user = useRouteStore(s => s.currentUser)
  const guest = ride.owner === DEVICE
  const saved = guest ? readGuestFtpW() : user?.ftpW ?? null
  // Freeze the effort at the finish line, even if recording continues behind results.
  const [ftp] = useState(() => rideFtp(ride.samples, saved))
  const [status, setStatus] = useState<Status>('suggested')
  const testId = race ? 'race-results-ftp' : 'indoor-done-ftp'
  const pending = status === 'suggested' || status === 'error'
  if (ftp === null || status === 'dismissed' || ride.owner !== currentOwner() || (!guest && !user) ||
      (pending && saved !== null && ftp <= saved)) return null

  async function save(ftpW: number) {
    if (ride.owner !== currentOwner()) return
    if (guest) {
      if ((readGuestFtpW() ?? 0) >= ftpW) return setStatus('dismissed')
      writeGuestFtpW(ftpW)
      setStatus(readGuestFtpW() === ftpW ? 'local' : 'error')
      return
    }
    setStatus('saving')
    try {
      const updated = await apiClient.updateProfile({ ftpW })
      if (ride.owner !== currentOwner()) return
      useRouteStore.getState().setCurrentUser(updated)
      setStatus('saved')
    } catch {
      setStatus('error')
    }
  }

  return (
    <div className="rounded-xl bg-accent-soft p-3" data-testid={testId}>
      <div role="status" className="flex items-center gap-2 font-semibold tabular-nums">
        <TrendingUp className="shrink-0 text-accent" size={22} aria-hidden="true" />
        {pending ? saved == null
          ? t('raceMode.firstFtp', { ftp })
          : t('raceMode.higherFtp', { saved, ftp, gain: ftp - saved })
          : t(`raceMode.ftp_${status}`, { ftp })}
      </div>
      {pending && <>
        <p className="mt-1 text-sm">{t('raceMode.ftpMethod')}</p>
        {status === 'error' && <p role="alert" className="mt-1 text-sm">{t('raceMode.ftpError')}</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={() => void save(ftp)} className="min-h-11 rounded-lg bg-accent px-3 text-sm font-semibold text-accent-foreground" data-testid={testId + (status === 'error' ? '-retry' : '-save')}>
            {t(status === 'error' ? 'raceMode.ftpRetrySave' : 'raceMode.useEstimate')}
          </button>
          <button type="button" onClick={() => setStatus('dismissed')} className="min-h-11 rounded-lg border border-border-strong px-3 text-sm font-semibold" data-testid={testId + '-keep-empty'}>
            {t('raceMode.notNow')}
          </button>
        </div>
      </>}
    </div>
  )
}

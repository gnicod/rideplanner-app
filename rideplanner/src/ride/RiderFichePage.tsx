import { useEffect, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { registerRaceStrings } from '../components/race-mode/strings'
import { RiderFicheView } from '../components/race-mode/RiderFicheView'
import { localRaces } from '../lib/race/race-local'
import { buildRiderFiche, readUcrWindow, type RiderFiche } from '../lib/race/ucr'
import { hrefFor } from './use-hash-route'
import { BACK, BUTTON_SECONDARY, CARD, PAGE } from './ride-ui'

/** Standalone rider fiche screen (#/ucr/rider/<rosterId>) */
export default function RiderFichePage({ rosterId }: { rosterId: string }) {
  registerRaceStrings()
  const { t } = useTranslation()
  const [fiche, setFiche] = useState<RiderFiche | null | undefined>(undefined)

  useEffect(() => {
    let live = true
    setFiche(undefined)
    void localRaces().then((races) => {
      if (!live) return
      setFiche(buildRiderFiche(rosterId, races, { window: readUcrWindow(), userName: t('raceMode.you') }))
    }).catch(() => {
      if (live) setFiche(null)
    })
    return () => { live = false }
  }, [rosterId, t])

  return (
    <main className={`${PAGE} pb-16`} data-testid="rider-fiche-page">
      <a href={hrefFor({ name: 'home', page: 'ucr' })} className={BACK}>
        <ArrowLeft size={18} aria-hidden="true" />
        {t('raceMode.ucr.backToUcr')}
      </a>
      <div className="mt-2">
        {fiche === undefined ? (
          <div className="h-48 animate-pulse rounded-card bg-bg-card" aria-busy="true" />
        ) : fiche === null ? (
          <div className={`${CARD} p-4`}>
            <p role="alert" className="text-[15px] text-text-main">{t('raceMode.ucr.riderNotFound')}</p>
            <a href={hrefFor({ name: 'home', page: 'ucr' })} className={`${BUTTON_SECONDARY} mt-4`}>
              {t('raceMode.ucr.backToUcr')}
            </a>
          </div>
        ) : (
          <RiderFicheView
            fiche={fiche}
            riderHref={(id) => hrefFor({ name: 'ucrRider', id })}
            raceHref={(clientId) => hrefFor({ name: 'race', id: clientId })}
          />
        )}
      </div>
    </main>
  )
}

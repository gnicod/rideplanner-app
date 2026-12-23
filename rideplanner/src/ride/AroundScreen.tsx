import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import World3dView from '../components/world3d/World3dView'
import { registerWorld3dStrings } from '../components/world3d/strings'
import { AroundLeg, STOPS, titleOf, type Journal } from '../lib/free-ride/around-world'
import { journalUploader, useAroundJournal } from '../lib/free-ride/around-sync'
import { passportStorage } from '../lib/free-ride/passport'
import { useAuth } from '../hooks/use-auth'
import { navigate } from './use-hash-route'
import { WORLD_RIDES } from './scenic-tours'
import { clearPendingWorkout, pendingWorkout } from '../lib/indoor/erg-selection'
import { AROUND_ROUTE_ID } from '../lib/free-ride/around-session'

/** One indoor session. Only the regional projection and landscape change. */
export default function AroundScreen({ start }: { start?: string }) {
  registerWorld3dStrings()
  const { getToken, isAuthenticated, isLoading } = useAuth()
  // The time goal or workout picked on the card, opened in Get ready
  const [workout] = useState(() => pendingWorkout(AROUND_ROUTE_ID))
  useEffect(() => { clearPendingWorkout() }, [])
  // Resume where the rider stopped, on this browser or another one
  const { journal, ready } = useAroundJournal(getToken, isAuthenticated, isLoading)
  if (!ready) return <div className="fixed inset-0 z-[60] bg-bg-main" aria-busy="true" data-testid="around-loading" />
  return <AroundRide first={journal} start={start} workout={workout} />
}

function AroundRide({ first, start, workout }: { first: Journal; start?: string; workout: ReturnType<typeof pendingWorkout> }) {
  const { t } = useTranslation()
  const { getToken, isAuthenticated } = useAuth()
  const uploader = useMemo(() => (isAuthenticated ? journalUploader(getToken) : null), [isAuthenticated, getToken])
  const account = useRef(uploader)
  useEffect(() => { account.current = uploader }, [uploader])
  // Every device save goes to the account too, so another browser resumes here
  const makeLeg = (journal: Journal, from?: string) => {
    const next = new AroundLeg(journal, passportStorage(), from)
    next.onSave = (j, final) => account.current?.save(j, final)
    return next
  }
  const [leg, setLeg] = useState(() => {
    const journal = { ...first }
    if (!journal.metres && start && STOPS.includes(start)) journal.id = start
    return makeLeg(journal)
  })
  useEffect(() => {
    if (!uploader) return
    const hide = () => { if (document.visibilityState === 'hidden') uploader.flush() }
    const leave = () => uploader.flush()
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', leave)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', leave)
      uploader.flush(false)
    }
  }, [uploader])
  const course = WORLD_RIDES.find((ride) => ride.world?.id === leg.id)
  return (
    <World3dView
      points={leg.initialPoints}
      routeName={t('rideApp.around.name') + ' · ' + titleOf(leg.id)}
      scenic={course?.style ?? 'galibier'}
      openWorld={leg.openWorld}
      around={leg}
      initialWorkout={workout}
      onCross={(journal) => setLeg(makeLeg(journal, leg.id))}
      onClose={() => navigate({ name: 'home', page: 'worlds' })}
    />
  )
}

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { pendingStravaUpload } from '../../lib/indoor/finish-upload'
import type { TokenGetter } from '../../lib/indoor/ride-sync'
import { connectStrava, disconnectStrava, stravaJob, stravaStatus, type StravaJob } from '../../lib/indoor/strava'
import { DescriptionPreview, StravaReview } from './StravaReview'
import { ConnectStrava } from './ConnectStrava'
import { StravaStateLine } from './StravaStateLine'

const BTN = 'min-h-11 px-4 rounded-xl border-2 border-[#FC5200] text-[#c2410c] dark:text-orange-400 text-[15px] font-semibold hover:bg-[#FC5200]/10 focus-visible:outline-2 focus-visible:outline-[#FC5200] disabled:opacity-50'

export function StravaButton({ getToken, rideId, detail = false }: { getToken: TokenGetter; rideId: string; detail?: boolean }) {
  const { t, i18n } = useTranslation()
  const [connected, setConnected] = useState(false)
  const [job, setJob] = useState<StravaJob | null>(null)
  const [busy, setBusy] = useState<'connect' | 'send' | 'disconnect' | null>(null)
  const [error, setError] = useState(false)
  const [revision, retry] = useState(0)
  const lock = useRef(false)
  const processing = job?.phase === 'sending' || job?.phase === 'processing'

  useEffect(() => {
    let live = true
    void (async () => {
      const pending = pendingStravaUpload(rideId)
      if (pending) {
        setBusy('send')
        await pending
        if (!live) return
        setBusy(null)
      }
      const status = await stravaStatus(getToken)
      if (!live || !status?.enabled) {
        if (live && detail) setError(true)
        return
      }
      setConnected(status.connected)
      const current = await stravaJob(getToken, rideId, false, i18n.language)
      if (live) {
        setJob(current)
        setError(!current)
      }
    })()
    return () => { live = false }
  }, [getToken, rideId, detail, revision, i18n.language])

  useEffect(() => {
    if (!connected || !processing || error) return
    let live = true
    let attempts = 0
    let timer: ReturnType<typeof setTimeout>
    async function poll() {
      const next = await stravaJob(getToken, rideId, false, i18n.language)
      if (!live) return
      if (!next) return setError(true)
      setJob(next)
      if (next.phase === 'sending' || next.phase === 'processing') {
        timer = setTimeout(poll, ++attempts < 10 ? 2500 : 15000)
      }
    }
    timer = setTimeout(poll, 2500)
    return () => { live = false; clearTimeout(timer) }
  }, [connected, processing, error, getToken, rideId, i18n.language])

  async function act(action: 'connect' | 'disconnect' | 'send') {
    if (lock.current) return
    lock.current = true
    setBusy(action)
    try {
      if (action === 'connect') {
        if (!await connectStrava(getToken, rideId)) setError(true)
      } else if (action === 'disconnect') {
        if (await disconnectStrava(getToken)) setConnected(false)
        else setError(true)
      } else {
        const next = await stravaJob(getToken, rideId, true, i18n.language, job?.description)
        if (!next) setError(true)
        else {
          setJob(next)
          if (next.phase === 'failed') retry(n => n + 1)
        }
      }
    } finally {
      lock.current = false
      setBusy(null)
    }
  }

  if (detail) return <StravaReview job={job} connected={connected} busy={!!busy} error={error}
    check={() => { setJob(null); setError(false); retry(n => n + 1) }}
    send={() => void act('send')} connect={() => void act('connect')} />
  if (error) return <div role="alert" className="text-sm">
    <p>{t('indoor.stravaOffline')}</p>
    <button className={BTN} onClick={() => { setJob(null); setError(false); retry(n => n + 1) }}>{t('indoor.stravaCheck')}</button>
  </div>
  if (!job) return busy === 'send' ? <p role="status">{t('indoor.stravaUploading')}</p> : null
  const sendable = job.phase === 'ready' || job.phase === 'failed'
  return <div className="flex flex-col items-start gap-2" data-testid="indoor-strava">
    {job.title && sendable && <p className="max-w-full break-words font-semibold" data-testid="strava-title">{job.title}</p>}
    <DescriptionPreview job={job} />
    {(sendable || (!connected && processing)) && <>
      <p className="text-sm text-text-muted">{t(connected ? 'indoor.stravaShare' : 'indoor.stravaAccountConsent')}</p>
      {connected ? <button type="button" className={BTN} disabled={!!busy} onClick={() => void act('send')}>
        {t('indoor.stravaUpload')}
      </button> : <ConnectStrava disabled={!!busy} onClick={() => void act('connect')} />}
    </>}
    {busy ? <p role="status">{t(busy === 'send' ? 'indoor.stravaUploading' : 'rideApp.loading')}</p> :
      <StravaStateLine job={job} />}
    {connected && !busy && <button type="button" className="min-h-11 text-sm text-text-muted underline"
      onClick={() => void act('disconnect')}>{t('indoor.stravaDisconnect')}</button>}
  </div>
}

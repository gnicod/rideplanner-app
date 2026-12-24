import { useEffect, useRef, useState } from 'react'
import { Check, Download, HardDrive, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { downloadRegion, installedRegions, listRegions, packsEnabled, removeRegion, type Region } from '../lib/world-v2/regions'
import { BUTTON_COMPACT } from '../components/ui/styles'
import { CARD, H3, HINT } from './ride-ui'

export function RegionalDownloads() {
  const { t, i18n } = useTranslation()
  const [available, setAvailable] = useState<Region[]>([])
  const [saved, setSaved] = useState<Region[]>([])
  const [busy, setBusy] = useState('')
  const [percent, setPercent] = useState(0)
  const [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => {
    if (!packsEnabled) return
    let disposed = false
    void installedRegions().then(items => { if (!disposed) setSaved(items) })
    void listRegions().then(items => { if (!disposed) setAvailable(items) })
    return () => { disposed = true; active.current?.abort() }
  }, [])

  const regions = new Map([...saved, ...available].map(r => [r.id, r]))
  if (!regions.size) return null
  const size = new Intl.NumberFormat(i18n.language, { style: 'unit', unit: 'megabyte', maximumFractionDigits: 1 })
  async function change(region: Region, remove: boolean) {
    const controller = new AbortController()
    active.current = controller
    setBusy(region.id)
    setPercent(0)
    setError('')
    try {
      if (remove) await removeRegion(region.id)
      else await downloadRegion(region, controller.signal, fraction => setPercent(Math.floor(fraction * 100)))
      setSaved(await installedRegions())
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof DOMException && e.name === 'QuotaExceededError'
        ? t('rideApp.packs.full') : t('rideApp.packs.error'))
    } finally {
      active.current = null
      setBusy('')
    }
  }

  return (
    <section className={CARD + ' p-4'} aria-labelledby="region-title">
      <h2 className={H3 + ' flex items-center gap-2'} id="region-title">
        <HardDrive size={19} aria-hidden="true" />{t('rideApp.packs.title')}
      </h2>
      <p className={HINT + ' mt-2'}>{t('rideApp.packs.hint')}</p>
      <ul className="mt-3 divide-y divide-border">
        {[...regions.values()].sort((a, b) => a.name.localeCompare(b.name)).map(region => {
          const local = saved.find(s => s.id === region.id)
          const updated = local && local.sha256 !== region.sha256
          return (
            <li key={region.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div>
                <div className="text-[15px] font-semibold">{region.name}</div>
                <div className="flex items-center gap-1 text-sm tabular-nums text-text-muted" role="status">
                  {busy === region.id ? percent + '%' : <>
                    {local && <><Check size={14} aria-hidden="true" />{t('rideApp.packs.saved')} · </>}
                    {size.format((local ?? region).bytes / 1e6)}
                  </>}
                </div>
              </div>
              <div className="flex gap-2">
                {busy === region.id ? (
                  <button type="button" className={BUTTON_COMPACT} onClick={() => active.current?.abort()}>{t('rideApp.packs.cancel')}</button>
                ) : <>
                  {(!local || updated) && <button type="button" className={BUTTON_COMPACT} disabled={!!busy}
                    onClick={() => void change(region, false)}>
                    <Download size={16} aria-hidden="true" />{t(updated ? 'rideApp.packs.update' : 'rideApp.packs.download')}
                  </button>}
                  {local && <button type="button" className={BUTTON_COMPACT} disabled={!!busy}
                    aria-label={t('rideApp.packs.remove', { name: region.name })} onClick={() => void change(region, true)}>
                    <Trash2 size={16} aria-hidden="true" />
                  </button>}
                </>}
              </div>
            </li>
          )
        })}
      </ul>
      {error && <p className={HINT} role="alert">{error}</p>}
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="text-xs text-text-muted underline underline-offset-2">© OpenStreetMap contributors · ODbL</a>
    </section>
  )
}

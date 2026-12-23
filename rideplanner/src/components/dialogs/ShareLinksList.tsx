import { useCallback, useEffect, useRef, useState } from 'react'
import { Copy, Check, Trash2, Loader2, Plus, Eye, CalendarClock } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../../store/route-store'
import { apiClient, type ShareLink } from '../../services/api-client'
import { endOfDayIso, relativeDay, shortDate, sortLinks, timeAgo, todayInputValue } from '../../lib/share-link-time'

interface ShareLinksListProps {
  routeId: string
  /** Bump to reload the list (a visibility change created or revoked links) */
  reloadKey: number
  /** Live links (and how many nobody opened) after every change, so Private / Link / Public follows */
  onActiveLinksChange: (count: number, unopened: number) => void
  /** Default race day for a new link's expiry (<input type="date"> value) */
  defaultRaceDay: string
  /** The default race day comes from the plan's departure, not a week from today */
  raceDayFromPlan?: boolean
  /** Appended to every link: `&t=..&e=..&m=..` (the plan's start, effort and soigneur margin, when a start is set) and `&fly=..&x=..` (Share from the flight) */
  timesQuery?: string
  /** A link was created or copied (the Route Check counts a shared check) */
  onShared?: () => void
}

type Expiry = 'never' | 'raceDay'

const MAX_LABEL = 40


const isOpened = (link: ShareLink) => link.openCount > 0 && !!link.lastOpenedAt

/**
 * Several labelled share links for one route: list with counters and expiry, New link,
 * Copy per link and Revoke with an inline confirm. The Links section of Export and share
 */
export function ShareLinksList({ routeId, reloadKey, onActiveLinksChange, defaultRaceDay, raceDayFromPlan = false, timesQuery = '', onShared }: ShareLinksListProps) {
  const shareUrl = (token: string) => `${window.location.origin}/?s=${token}${timesQuery}`
  const { t, i18n } = useTranslation()
  const addToast = useRouteStore((s) => s.addToast)
  const [links, setLinks] = useState<ShareLink[] | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  // Revoke asks inline, on the link's own row, instead of a second modal
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [label, setLabel] = useState('')
  // New links expire after race day by default: a team link rarely needs to outlive the event
  const [expiry, setExpiry] = useState<Expiry>('raceDay')
  const [raceDay, setRaceDay] = useState(defaultRaceDay)
  const [creating, setCreating] = useState(false)

  // A ref, so an inline callback from the parent doesn't refetch the list on every render
  const onChangeRef = useRef(onActiveLinksChange)
  useEffect(() => { onChangeRef.current = onActiveLinksChange })

  const publish = useCallback((next: ShareLink[]) => {
    setLinks(next)
    const live = next.filter((l) => !l.expired)
    onChangeRef.current(live.length, live.filter((l) => l.openCount === 0).length)
  }, [])

  useEffect(() => {
    let cancelled = false
    apiClient.listShareLinks(routeId)
      .then((list) => { if (!cancelled) publish(list) })
      .catch(() => {
        if (cancelled) return
        setLinks([])
        addToast(t('share.loadError'), 'error')
      })
    return () => { cancelled = true }
  }, [routeId, reloadKey, publish, addToast, t])

  const copy = async (link: ShareLink) => {
    try {
      await navigator.clipboard.writeText(shareUrl(link.token))
      setCopiedId(link.id)
      addToast(t('routes.linkCopied'), 'success')
      onShared?.()
    } catch {
      addToast(t('share.copyError'), 'error')
    }
  }

  const revoke = async (link: ShareLink) => {
    setBusyId(link.id)
    setConfirmRevokeId(null)
    try {
      await apiClient.revokeShareLink(routeId, link.id)
      publish((links ?? []).filter((l) => l.id !== link.id))
      addToast(t('share.revoked'), 'success')
    } catch {
      addToast(t('routes.updateError'), 'error')
    } finally {
      setBusyId(null)
    }
  }

  const trimmed = label.trim()
  const canCreate = trimmed.length > 0 && (expiry === 'never' || raceDay !== '') && !creating

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canCreate) return
    setCreating(true)
    try {
      const link = await apiClient.createShareLink(routeId, {
        label: trimmed,
        expiresAt: expiry === 'raceDay' ? endOfDayIso(raceDay) : null,
      })
      publish([...(links ?? []), link])
      setFormOpen(false)
      setLabel('')
      addToast(t('share.createdToast', { label: link.label }), 'success')
      onShared?.()
    } catch {
      addToast(t('share.createError'), 'error')
    } finally {
      setCreating(false)
    }
  }

  const lang = i18n.language

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[13px] text-text-muted leading-relaxed">{t('share.explain')}</p>

      {links === null ? (
        <div className="flex justify-center py-4 text-text-muted"><Loader2 size={18} className="animate-spin" /></div>
      ) : links.length === 0 ? (
        <p className="text-sm text-text-muted py-2">{t('share.empty')}</p>
      ) : (
        <ul aria-label={t('share.listLabel')} className="flex flex-col gap-2">
          {sortLinks(links).map((link) => (
            <li
              key={link.id}
              aria-label={link.label}
              className={`rounded-lg border p-3 flex flex-col gap-2 ${link.expired ? 'border-border opacity-70' : 'border-border bg-bg-main'}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-text-main truncate">{link.label}</p>
                  <p className="text-xs text-text-muted">
                    {t('share.createdOn', { date: shortDate(link.createdAt, lang) })}
                    {' · '}
                    {link.expired ? (
                      <span className="text-danger font-medium">
                        {link.expiresAt ? t('share.expiredOn', { date: shortDate(link.expiresAt, lang) }) : t('share.expiredBadge')}
                      </span>
                    ) : link.expiresAt ? (
                      t('share.expiresOn', { date: shortDate(link.expiresAt, lang), relative: relativeDay(link.expiresAt, lang) })
                    ) : (
                      t('share.neverExpires')
                    )}
                  </p>
                  {link.openCount > 0 && link.lastOpenedAt ? (
                    <p className="text-xs text-text-muted flex items-center gap-1 mt-0.5">
                      <Eye size={12} className="shrink-0" />
                      {t('share.opened', { count: link.openCount, ago: timeAgo(link.lastOpenedAt, lang) })}
                    </p>
                  ) : (
                    // Nobody opened it: said plainly, not muted, so the owner resends it
                    <p className="text-xs text-text-main font-medium flex items-center gap-1 mt-0.5">
                      <Eye size={12} className="shrink-0" />
                      {t('share.notOpened')}
                    </p>
                  )}
                </div>
                <div className="flex gap-1 shrink-0">
                  {!link.expired && (
                    <button
                      onClick={() => copy(link)}
                      aria-label={t(isOpened(link) ? 'share.copyLink' : 'share.copyAgainLink', { label: link.label })}
                      className="min-h-11 min-w-11 pointer-fine:min-h-8 px-3 flex items-center justify-center gap-1.5 rounded-lg border border-border bg-bg-card text-text-main text-xs font-semibold whitespace-nowrap hover:border-accent/50 hover:text-accent transition-colors"
                    >
                      {copiedId === link.id ? <Check size={14} /> : <Copy size={14} />}
                      {/* Labelled on phones too: an icon alone didn't read as "send it again" */}
                      <span>{copiedId === link.id ? t('share.copied') : t(isOpened(link) ? 'share.copy' : 'share.copyAgain')}</span>
                    </button>
                  )}
                  <button
                    onClick={() => setConfirmRevokeId(confirmRevokeId === link.id ? null : link.id)}
                    disabled={busyId === link.id}
                    aria-expanded={confirmRevokeId === link.id}
                    aria-label={t('share.revokeLink', { label: link.label })}
                    title={t('share.revoke')}
                    className="min-h-11 min-w-11 pointer-fine:min-h-8 pointer-fine:min-w-8 flex items-center justify-center rounded-lg border border-border text-danger hover:bg-danger hover:text-text-inverse hover:border-danger transition-colors disabled:opacity-50"
                  >
                    {busyId === link.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                  </button>
                </div>
              </div>
              {confirmRevokeId === link.id && (
                <div role="group" aria-label={t('share.revokeAsk', { label: link.label })} className="flex flex-wrap items-center gap-2 rounded-lg border border-danger/40 bg-danger/5 px-2.5 py-2">
                  <span className="flex-1 min-w-[10rem] text-[12.5px] text-text-main">{t('share.revokeAsk', { label: link.label })}</span>
                  <button
                    type="button"
                    onClick={() => setConfirmRevokeId(null)}
                    className="min-h-11 pointer-fine:min-h-8 px-3 rounded-lg border border-border text-[12px] font-semibold text-text-main hover:bg-bg-card transition-colors"
                  >
                    {t('routes.cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={() => revoke(link)}
                    className="min-h-11 pointer-fine:min-h-8 px-3 rounded-lg bg-danger text-text-inverse text-[12px] font-semibold hover:bg-danger/90 transition-colors"
                  >
                    {t('share.revokeConfirm')}
                  </button>
                </div>
              )}
              {!link.expired && (
                <input
                  readOnly
                  value={shareUrl(link.token)}
                  aria-label={t('share.urlFor', { label: link.label })}
                  onFocus={(e) => e.target.select()}
                  className="w-full min-w-0 h-8 px-2 rounded-md border border-border bg-bg-card text-text-muted text-[11px] font-mono-data focus:outline-none focus:ring-2 focus:ring-accent/50"
                />
              )}
            </li>
          ))}
        </ul>
      )}

      {formOpen ? (
        <form onSubmit={create} aria-label={t('share.newLink')} className="rounded-lg border border-accent/40 p-3 flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
            {t('share.labelField')}
            <input
              autoFocus
              value={label}
              maxLength={MAX_LABEL}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={t('share.labelPlaceholder')}
              className="min-h-11 pointer-fine:min-h-9 px-3 rounded-lg border border-border bg-bg-main text-text-main text-sm focus:outline-none focus:ring-2 focus:ring-accent/50"
            />
          </label>
          <div role="radiogroup" aria-label={t('share.expiryField')} className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-bg-main border border-border">
            {(['never', 'raceDay'] as const).map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={expiry === id}
                onClick={() => setExpiry(id)}
                className={`min-h-11 pointer-fine:min-h-8 flex items-center justify-center gap-1.5 rounded-md text-xs font-semibold transition-colors ${
                  expiry === id ? 'bg-bg-card text-accent shadow-sm border border-accent/30' : 'text-text-muted hover:text-text-main border border-transparent'
                }`}
              >
                {id === 'raceDay' && <CalendarClock size={13} />}
                {t(id === 'never' ? 'share.neverExpires' : 'share.afterRaceDay')}
              </button>
            ))}
          </div>
          {expiry === 'raceDay' && (
            <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
              {t('share.raceDay')}
              <input
                type="date"
                value={raceDay}
                min={todayInputValue()}
                onChange={(e) => setRaceDay(e.target.value)}
                className="min-h-11 pointer-fine:min-h-9 px-3 rounded-lg border border-border bg-bg-main text-text-main text-sm focus:outline-none focus:ring-2 focus:ring-accent/50"
              />
              <span className="font-normal">
                {t('share.raceDayHint')}
                {raceDay === defaultRaceDay && ` ${t(raceDayFromPlan ? 'share.raceDayFromPlan' : 'share.raceDayWeekOut')}`}
              </span>
            </label>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="flex-1 min-h-11 px-4 rounded-lg border border-border text-text-main text-sm font-medium hover:bg-bg-main transition-colors"
            >
              {t('routes.cancel')}
            </button>
            <button
              type="submit"
              disabled={!canCreate}
              className="flex-1 min-h-11 px-4 flex items-center justify-center gap-1.5 rounded-lg bg-accent text-accent-foreground text-sm font-semibold hover:bg-accent-hover transition-colors disabled:opacity-50"
            >
              {creating && <Loader2 size={14} className="animate-spin" />}
              {t('share.create')}
            </button>
          </div>
        </form>
      ) : (
        <button
          onClick={() => {
            // Each new link starts from the plan's race day, whatever the last one used
            setExpiry('raceDay')
            setRaceDay(defaultRaceDay)
            setFormOpen(true)
          }}
          className="min-h-11 px-4 flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-border text-text-main text-sm font-medium hover:bg-bg-main transition-colors"
        >
          <Plus size={15} /> {t('share.newLink')}
        </button>
      )}
    </div>
  )
}

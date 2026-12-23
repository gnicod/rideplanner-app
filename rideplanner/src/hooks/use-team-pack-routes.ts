import { useCallback, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useRouteStore } from '../store/route-store'
import { useTeamPackStore, type TeamPackRow } from '../store/team-pack-store'
import { apiClient, SHARE_PREVIEW_PARAM } from '../services/api-client'
import { coordsWithElevation } from '../lib/course-coords'
import { effectiveStart } from '../lib/team-pack'
import { usableStart } from '../lib/pack-forecast'
import { useAppMode } from '../store/app-mode-store'
import type { PackRowLink, PackRowSaved } from '../lib/team-pack-persist'
import { copyAllText, linkClock, linkLabel, linkNeedsRename, packShareUrl, saveRow, saveRowsInOrder, syncLinkLabel, type SaveApi } from '../lib/team-pack-save'

const VALID_PROVIDERS: readonly string[] = ['brouter', 'osrm', 'valhalla']
const VALID_PROFILES: readonly string[] = ['cycling', 'road', 'gravel', 'mtb', 'foot']

/** Link counts fetched this many routes at a time when the pack opens */
const COUNT_CONCURRENCY = 4

/**
 * The rider's link, with the start its /team row shows (`&t=`, the typed start else the
 * file's). The start chip shows only with Team tools on, so only then does the link carry it.
 * A start the app can't use (none, or a file time more than a day past: the row reads "Set
 * start") sends no `&t=`
 */
export function linkStartOf(
  row: Pick<TeamPackRow, 'startTime' | 'startOverride'>,
  teamMode = useAppMode.getState().mode === 'team',
  now = Date.now(),
): number | null {
  return teamMode ? usableStart(effectiveStart(row), now) : null
}

const currentRow = (row: TeamPackRow) => useTeamPackStore.getState().rows?.find((r) => r.id === row.id) ?? row
const urlOf = (row: TeamPackRow, link: PackRowLink) => packShareUrl(window.location.origin, link.token, linkStartOf(currentRow(row)))

/**
 * "Open as rider": the exact link the rider gets, plus `&preview=1`. The new tab shares the
 * owner's login, so the backend sees the owner and doesn't count it as the rider's open
 */
export const riderPreviewUrl = (row: TeamPackRow, link: PackRowLink) => `${urlOf(row, link)}&${SHARE_PREVIEW_PARAM}=1`

/** The link's label PATCH failed (not a 404): the row says "Name not saved · Retry" */
class NameNotSavedError extends Error {}

/**
 * The Team pack's account side (logged in): save every row as a route of the rider's
 * library, one after the other, and give each rider a named share link. A row keeps its
 * route id (in the stored pack), so saving again updates that route instead of adding a
 * copy. No polling: link opens are fetched once, when the pack view opens
 */
export function useTeamPackRoutes() {
  const { t } = useTranslation()
  const addToast = useRouteStore((s) => s.addToast)
  const routingProfile = useRouteStore((s) => s.routingProfile)
  const routingProvider = useRouteStore((s) => s.routingProvider)
  const patchRow = useTeamPackStore((s) => s.patchRow)
  const patchRows = useTeamPackStore((s) => s.patchRows)
  const [progress, setProgress] = useState<{ n: number; total: number } | null>(null)
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set())
  // Rows whose link still carries the old name (the rename PATCH failed)
  const [nameFailed, setNameFailed] = useState<ReadonlySet<string>>(new Set())
  const [retryingName, setRetryingName] = useState<string | null>(null)
  const [retrying, setRetrying] = useState<string | null>(null)
  const [linkingId, setLinkingId] = useState<string | null>(null)
  const [linkProgress, setLinkProgress] = useState<{ n: number; total: number } | null>(null)
  const [checkingOpens, setCheckingOpens] = useState(false)
  const savingRef = useRef(false)

  const api: SaveApi<TeamPackRow> = {
    create: (row) => apiClient.createRoute({
      name: row.name.trim() || row.fileName,
      // The backend stores [lng, lat, ele]: a file without heights gets 0
      coordinates: coordsWithElevation(row.data.coordinates, row.data.elevationData).map((c) => [c[0], c[1], c[2] ?? 0] as [number, number, number]),
      elevationData: row.data.elevationData,
      totalDistance: row.data.totalDistance || row.distance,
      // Same guard as Save route: an unknown local value would fail the DTO's enum
      provider: VALID_PROVIDERS.includes(routingProvider) ? routingProvider : 'brouter',
      profile: VALID_PROFILES.includes(routingProfile) ? routingProfile : 'road',
    }) as Promise<{ id: string }>,
    // The course never changes in a pack: only the name goes up again
    update: (routeId, row) => apiClient.updateRoute(routeId, { name: row.name.trim() || row.fileName }),
    renameLink: (routeId, linkId, label) => apiClient.updateShareLink(routeId, linkId, { label }),
  }

  const toggleIn = (id: string, on: boolean) => (prev: ReadonlySet<string>) => {
    if (prev.has(id) === on) return prev
    const next = new Set(prev)
    if (on) next.add(id)
    else next.delete(id)
    return next
  }
  const markFailed = (id: string, on: boolean) => setFailed(toggleIn(id, on))
  const markNameFailed = (id: string, on: boolean) => setNameFailed(toggleIn(id, on))

  /**
   * A local "sent" tick on each row whose link was just copied, with the start the link
   * carried (kept with the pack): a start changed later makes the row ask for a new copy
   */
  const markSent = (ids: readonly string[]) => {
    const at = Date.now()
    const patches: Record<string, PackRowSaved> = {}
    for (const row of useTeamPackStore.getState().rows ?? []) {
      if (ids.includes(row.id) && row.link) patches[row.id] = { link: { ...row.link, sentAt: at, sentClock: linkClock(linkStartOf(row)) } }
    }
    patchRows(patches)
  }

  /** Save every row that is new or renamed, in the pack order, with "Saving 7 of 28" */
  const saveAll = async () => {
    const rows = useTeamPackStore.getState().rows
    if (savingRef.current || !rows) return
    savingRef.current = true
    try {
      let names = 0
      const failedIds = await saveRowsInOrder(rows, api, {
        onProgress: (n, total) => setProgress({ n, total }),
        onSaved: (row, { linkRenameFailed, ...res }) => {
          patchRow(row.id, res)
          markFailed(row.id, false)
          markNameFailed(row.id, !!linkRenameFailed)
          if (linkRenameFailed) names++
        },
        onFailed: (row) => markFailed(row.id, true),
        stopped: () => useTeamPackStore.getState().rows === null,
      })
      if (useTeamPackStore.getState().rows === null) return
      if (failedIds.length > 0) addToast(t('teamPack.saveSomeFailed', { count: failedIds.length }), 'error')
      else if (names > 0) addToast(t('teamPack.namesNotSaved', { count: names }), 'error')
      else addToast(t('teamPack.saveDone'), 'success')
    } finally {
      savingRef.current = false
      setProgress(null)
    }
  }

  /** One row again, after a failure */
  const retryRow = async (row: TeamPackRow) => {
    if (savingRef.current) return
    savingRef.current = true
    setRetrying(row.id)
    try {
      const { linkRenameFailed, ...res } = await saveRow(row, api)
      patchRow(row.id, res)
      markFailed(row.id, false)
      markNameFailed(row.id, !!linkRenameFailed)
    } catch {
      addToast(t('teamPack.saveRowFailed', { name: row.name }), 'error')
    } finally {
      savingRef.current = false
      setRetrying(null)
    }
  }

  /**
   * The row's link, made on first use (label = the rider's name, expiry as picked). A
   * rider renamed since gets the new name on the link first, so what is copied and what
   * the owner sees in Export and share agree; a link revoked since is made again
   */
  const ensureLink = async (row: TeamPackRow, expiresAt: string | null): Promise<PackRowLink> => {
    if (row.link && !linkNeedsRename(row)) return row.link
    if (row.link) {
      let renamed: PackRowLink | null
      try {
        renamed = await syncLinkLabel(row, api.renameLink)
      } catch {
        markNameFailed(row.id, true)
        throw new NameNotSavedError()
      }
      markNameFailed(row.id, false)
      if (renamed) {
        patchRow(row.id, { link: renamed })
        return renamed
      }
    }
    if (!row.routeId) throw new Error('row not saved')
    const label = linkLabel(row)
    const created = await apiClient.createShareLink(row.routeId, { label, expiresAt })
    const link = { id: created.id, token: created.token, openCount: created.openCount, label }
    patchRow(row.id, { link })
    return link
  }

  const copy = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      return false
    }
  }

  /** Link button: make the rider's link if needed, then copy it */
  const copyLink = async (row: TeamPackRow, expiresAt: string | null) => {
    if (linkingId !== null) return
    setLinkingId(row.id)
    try {
      const link = await ensureLink(row, expiresAt)
      if (await copy(urlOf(row, link))) {
        markSent([row.id])
        addToast(t('teamPack.linkCopied', { name: row.name }), 'success')
      } else addToast(t('share.copyError'), 'error')
    } catch (err) {
      addToast(err instanceof NameNotSavedError ? t('teamPack.nameNotSavedToast', { name: row.name }) : t('share.createError'), 'error')
    } finally {
      setLinkingId(null)
    }
  }

  /**
   * Every saved rider's link as plain text, one per line. Links not made yet are made
   * first. The copy can lose the browser's permission after a long wait (Safari): then
   * the links are ready and a second tap copies at once
   */
  const copyAll = async (title: string, expiresAt: string | null) => {
    if (linkProgress !== null || linkingId !== null) return
    const saved = (useTeamPackStore.getState().rows ?? []).filter((r) => r.routeId)
    if (saved.length === 0) return
    const entries: { id: string; name: string; url: string }[] = []
    let made = 0
    const missing = saved.filter((r) => !r.link).length
    try {
      for (const row of saved) {
        if (!row.link) setLinkProgress({ n: ++made, total: missing })
        entries.push({ id: row.id, name: row.name, url: urlOf(row, await ensureLink(row, expiresAt)) })
      }
    } catch (err) {
      addToast(err instanceof NameNotSavedError ? t('teamPack.namesNotSaved', { count: 1 }) : t('share.createError'), 'error')
      return
    } finally {
      setLinkProgress(null)
    }
    if (await copy(copyAllText(title, entries))) {
      markSent(entries.map((e) => e.id))
      addToast(t('teamPack.allCopied', { count: entries.length }), 'success')
    } else addToast(made > 0 ? t('teamPack.linksReadyCopyAgain') : t('share.copyError'), made > 0 ? 'info' : 'error')
  }

  /** One rider's link from the "who hasn't opened it" list */
  const copyExisting = async (row: TeamPackRow) => {
    if (!row.link) return
    if (await copy(urlOf(row, row.link))) {
      markSent([row.id])
      addToast(t('teamPack.linkCopied', { name: row.name }), 'success')
    } else addToast(t('share.copyError'), 'error')
  }

  /** "Name not saved · Retry": the link's label again, on its own */
  const retryName = async (row: TeamPackRow) => {
    if (retryingName !== null) return
    if (!row.link || !row.routeId) { markNameFailed(row.id, false); return }
    setRetryingName(row.id)
    try {
      const link = await syncLinkLabel(row, api.renameLink)
      patchRow(row.id, { link })
      markNameFailed(row.id, false)
    } catch {
      addToast(t('teamPack.nameNotSavedToast', { name: row.name }), 'error')
    } finally {
      setRetryingName(null)
    }
  }

  /**
   * How many times each rider's link was opened, once per opening of the pack view.
   * A link revoked since (Export and share) is forgotten: the next Link makes a new one
   */
  const refreshOpens = useCallback(async () => {
    const linked = (useTeamPackStore.getState().rows ?? []).filter((r) => r.routeId && r.link)
    if (linked.length === 0) return
    setCheckingOpens(true)
    const patches: Record<string, PackRowSaved> = {}
    let next = 0
    const worker = async () => {
      while (next < linked.length) {
        const row = linked[next++]
        try {
          const list = await apiClient.listShareLinks(row.routeId as string)
          const found = list.find((l) => l.id === row.link?.id)
          if (!found) patches[row.id] = { link: null }
          // The label too: an older stored pack doesn't know it, and the owner may rename it in Export and share
          else if (found.openCount !== row.link?.openCount || found.label !== row.link?.label) patches[row.id] = { link: { ...(row.link as PackRowLink), openCount: found.openCount, label: found.label } }
        } catch {
          // Offline or a deleted route: keep what the row knew
        }
      }
    }
    try {
      await Promise.all(Array.from({ length: Math.min(COUNT_CONCURRENCY, linked.length) }, worker))
    } finally {
      setCheckingOpens(false)
    }
    if (useTeamPackStore.getState().rows !== null) patchRows(patches)
  }, [patchRows])

  return { saveAll, progress, failed, retryRow, retrying, nameFailed, retryName, retryingName, copyLink, linkingId, copyAll, linkProgress, copyExisting, refreshOpens, checkingOpens }
}

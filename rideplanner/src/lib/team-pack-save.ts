// "Save pack as routes" and the riders' links, pure parts: which rows need a save, the
// sequential save queue (a re-save updates the route it made, never duplicates it), the
// link label (kept in step with the rider's name), and the plain-text "Copy all" list.
// The API calls are passed in

import type { PackRowLink } from './team-pack-persist'
import { clockOf } from './team-pack'

/** Share link labels are 40 characters at most (backend CreateShareLinkDto) */
export const LINK_LABEL_MAX = 40

export interface SaveableRow {
  id: string
  name: string
  fileName: string
  routeId?: string | null
  savedName?: string | null
  link?: PackRowLink | null
}

export interface SaveResult {
  routeId: string
  savedName: string
  /** Only when the link changed: its new label, or null when it is gone (revoked, or its route deleted) */
  link?: PackRowLink | null
  /**
   * The route was saved but its link kept the old label (the PATCH failed, not a 404): the
   * row shows "Name not saved · Retry" instead of failing the whole row
   */
  linkRenameFailed?: true
}

/** PATCH /routes/:id/share-links/:linkId with the new label */
export type RenameLink = (routeId: string, linkId: string, label: string) => Promise<unknown>

export interface SaveApi<R extends SaveableRow> {
  /** POST /routes: the new route's id */
  create: (row: R) => Promise<{ id: string }>
  /** PUT /routes/:id with the new name (the course itself never changes in a pack) */
  update: (routeId: string, row: R) => Promise<unknown>
  renameLink: RenameLink
}

/**
 * The label the row's link has on the server: as last fetched, else the one it was made
 * with (the name saved then). Null without a link
 */
export function currentLinkLabel(row: SaveableRow): string | null {
  if (!row.link) return null
  return row.link.label ?? linkLabel({ name: row.savedName ?? row.name, fileName: row.fileName })
}

/** The rider was renamed since the link was made: the link still shows the old name */
export function linkNeedsRename(row: SaveableRow): boolean {
  return !!row.routeId && !!row.link && currentLinkLabel(row) !== linkLabel(row)
}

/** Never saved, renamed since its save, or its link still carries the old name */
export function needsSave(row: SaveableRow): boolean {
  return !row.routeId || row.savedName !== row.name || linkNeedsRename(row)
}

const isNotFound = (err: unknown) =>
  typeof err === 'object' && err !== null && (err as { status?: unknown }).status === 404

/**
 * Give the row's link the row's current name. A link revoked since (404) is forgotten
 * (null): the next Link makes a new one. Other errors throw
 */
export async function syncLinkLabel(row: SaveableRow, rename: RenameLink): Promise<PackRowLink | null> {
  if (!row.link || !row.routeId) return null
  const label = linkLabel(row)
  try {
    await rename(row.routeId, row.link.id, label)
    return { ...row.link, label }
  } catch (err) {
    if (isNotFound(err)) return null
    throw err
  }
}

/**
 * Save one row: update the route it made before, or create one, and rename its link when
 * the rider's name changed. A route deleted since (404) is created again, so the row is
 * never stuck; its old link went with it
 */
export async function saveRow<R extends SaveableRow>(row: R, api: SaveApi<R>): Promise<SaveResult> {
  if (row.routeId) {
    let gone = false
    if (row.savedName !== row.name) {
      try {
        await api.update(row.routeId, row)
      } catch (err) {
        if (!isNotFound(err)) throw err
        gone = true
      }
    }
    if (!gone) {
      const result: SaveResult = { routeId: row.routeId, savedName: row.name }
      if (linkNeedsRename(row)) {
        try {
          result.link = await syncLinkLabel(row, api.renameLink)
        } catch {
          result.linkRenameFailed = true
        }
      }
      return result
    }
  }
  const created = await api.create(row)
  return { routeId: created.id, savedName: row.name, ...(row.link ? { link: null } : {}) }
}

export interface SaveQueueHooks<R> {
  /** Before each row: n is 1-based, over the rows that need a save */
  onProgress?: (n: number, total: number, row: R) => void
  onSaved?: (row: R, result: SaveResult) => void
  onFailed?: (row: R, err: unknown) => void
  /** Checked before each row: stop early (the pack was closed) */
  stopped?: () => boolean
}

/**
 * Save the rows that need it, one after the other (28 long routes at once would be
 * megabytes in flight). A failure doesn't stop the queue: the row is reported and can be
 * retried on its own. Returns the ids of the rows that failed
 */
export async function saveRowsInOrder<R extends SaveableRow>(rows: readonly R[], api: SaveApi<R>, hooks: SaveQueueHooks<R> = {}): Promise<string[]> {
  const todo = rows.filter(needsSave)
  const failed: string[] = []
  for (let i = 0; i < todo.length; i++) {
    if (hooks.stopped?.()) break
    const row = todo[i]
    hooks.onProgress?.(i + 1, todo.length, row)
    try {
      // Not inside onSaved?.(...): optional chaining would skip the save when no hook is given
      const result = await saveRow(row, api)
      hooks.onSaved?.(row, result)
    } catch (err) {
      failed.push(row.id)
      hooks.onFailed?.(row, err)
    }
  }
  return failed
}

/** The share link's label: the rider's name, trimmed to 40 code points (never empty) */
export function linkLabel(row: Pick<SaveableRow, 'name' | 'fileName'>): string {
  const pick = row.name.trim() || row.fileName.replace(/\.[^.]+$/, '').trim() || 'Rider'
  return Array.from(pick).slice(0, LINK_LABEL_MAX).join('').trim()
}

/**
 * The address a rider opens: the app with `?s=<token>` (read only, no login). `start`: the
 * start the /team row shows (its typed start, else its file's), as `&t=HH:MM`, the soigneur
 * link's param: the rider's ETAs and feed windows follow it, read only. No start shown on
 * the row, none in the link
 */
export function packShareUrl(origin: string, token: string, start: number | null = null): string {
  const clock = linkClock(start)
  return `${origin}/?s=${token}${clock ? `&t=${clock}` : ''}`
}

/** The `&t=` a link gets for this start: 'HH:MM', '' for none */
export function linkClock(start: number | null): string {
  return start !== null && Number.isFinite(start) ? clockOf(start) : ''
}

/**
 * The link went out with another start than the row shows now (the start was typed or reset
 * after the copy): the rider's times are off until the link is copied again. Links copied
 * before the start was recorded never warn
 */
export function linkStartChanged(link: Pick<PackRowLink, 'sentAt' | 'sentClock'> | null | undefined, start: number | null): boolean {
  if (!link || link.sentAt === undefined || link.sentClock === undefined) return false
  return link.sentClock !== linkClock(start)
}

/**
 * "Copy all": plain text for a chat or an email, the title then one rider per line.
 * No markdown, so it reads the same wherever it is pasted
 */
export function copyAllText(title: string, entries: ReadonlyArray<{ name: string; url: string }>): string {
  const lines = entries.map((e) => `${e.name.trim() || '—'} – ${e.url}`)
  return [title.trim(), ...lines].filter((l) => l !== '').join('\n')
}

/** Rows with a link: how many were opened, and who hasn't opened theirs yet */
export function openedSummary<R extends SaveableRow>(rows: readonly R[]): { opened: number; total: number; missing: R[] } {
  const linked = rows.filter((r) => r.routeId && r.link)
  const missing = linked.filter((r) => (r.link?.openCount ?? 0) === 0)
  return { opened: linked.length - missing.length, total: linked.length, missing }
}

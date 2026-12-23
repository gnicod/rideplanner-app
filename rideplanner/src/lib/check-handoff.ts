// The /about hero drop zone (behind a flag until the founder OKs the copy) hands the dropped
// file to the planner in this tab's sessionStorage, then opens `/?check=about`. The planner
// takes it once (and removes it). Nothing leaves the browser. The about page writes the same
// shape from its inline script (about/render.ts)
//
// The same shape carries a checked file over the Auth0 login redirect (R40 C, "Share the
// check" logged out): the planner opens its check again after the login, and Save resumes

export const CHECK_HANDOFF_KEY = 'rideplanner:check-file:v1'

/** A checked file waiting for the end of a login round trip (this tab only) */
export const CHECK_RESUME_KEY = 'rideplanner:check-resume:v1'

/** `?check=about` on the planner URL: a file is waiting */
export const CHECK_HANDOFF_PARAM = 'check'

/** `?check=sample`: no file, the planner checks our bundled sample (lib/check-sample) */
export const CHECK_SAMPLE_PARAM_VALUE = 'sample'

export interface CheckHandoff {
  name: string
  /** 'text' for a GPX, 'base64' for a FIT */
  encoding: 'text' | 'base64'
  data: string
}

type ReadStorage = Pick<Storage, 'getItem' | 'removeItem'>

/** Read and remove a waiting file; null when there is none or it can't be read */
function takeFile(key: string, storage: ReadStorage): File | null {
  let raw: string | null = null
  try {
    raw = storage.getItem(key)
    storage.removeItem(key)
  } catch {
    return null
  }
  if (!raw) return null
  try {
    const h = JSON.parse(raw) as CheckHandoff
    if (typeof h?.name !== 'string' || typeof h.data !== 'string') return null
    if (!/\.(gpx|fit)$/i.test(h.name)) return null
    if (h.encoding === 'base64') {
      const bin = atob(h.data)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      return new File([bytes], h.name)
    }
    return new File([h.data], h.name, { type: 'application/gpx+xml' })
  } catch {
    return null
  }
}

/** The file dropped on /about */
export function takeAboutCheckFile(storage: ReadStorage = sessionStorage): File | null {
  return takeFile(CHECK_HANDOFF_KEY, storage)
}

/** The checked file parked before a login redirect */
export function takeCheckResume(storage: ReadStorage = sessionStorage): File | null {
  return takeFile(CHECK_RESUME_KEY, storage)
}

/** A checked file is parked for after the login (read at boot, before anything takes it) */
export function hasCheckResume(storage: Pick<Storage, 'getItem'> | null = typeof sessionStorage === 'undefined' ? null : sessionStorage): boolean {
  try {
    return !!storage?.getItem(CHECK_RESUME_KEY)
  } catch {
    return false
  }
}

function toBase64(bytes: Uint8Array): string {
  let bin = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  return btoa(bin)
}

/** The handoff of a parsed file: a GPX's text or a FIT's bytes; null when neither was kept */
export function handoffOf(file: { kind: 'gpx' | 'fit'; name?: string; text?: string; raw: Uint8Array | null }): CheckHandoff | null {
  if (file.kind === 'gpx') return file.text !== undefined ? { name: file.name ?? 'route.gpx', encoding: 'text', data: file.text } : null
  return file.raw ? { name: file.name ?? 'route.fit', encoding: 'base64', data: toBase64(file.raw) } : null
}

/**
 * Park a checked file for after the login redirect. False when it can't be kept (storage
 * blocked or full: a very big file): the rider logs in and drops it again
 */
export function parkCheckForLogin(handoff: CheckHandoff | null, storage: Pick<Storage, 'setItem'> = sessionStorage): boolean {
  if (!handoff) return false
  try {
    storage.setItem(CHECK_RESUME_KEY, JSON.stringify(handoff))
    return true
  } catch {
    return false
  }
}

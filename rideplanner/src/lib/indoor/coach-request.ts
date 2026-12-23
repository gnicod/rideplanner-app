import type { TokenGetter } from './ride-sync'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/v1'

type Result<T> = { ok: true; data: T } | { ok: false; offline: boolean; status: number; error: string | null }

export async function request<T>(path: string, getToken: TokenGetter, init: RequestInit = {}): Promise<Result<T>> {
  try {
    const token = await getToken()
    if (!token) return { ok: false, offline: false, status: 0, error: null }
    const res = await fetch(`${API_URL}${path}`, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } })
    if (!res.ok) {
      let error: string | null = null
      try { error = ((await res.json()) as { error?: string }).error ?? null } catch { /* no JSON body */ }
      return { ok: false, offline: false, status: res.status, error }
    }
    return { ok: true, data: res.status === 204 ? ({} as T) : ((await res.json()) as T) }
  } catch {
    return { ok: false, offline: true, status: 0, error: null }
  }
}

/**
 * What the rider was doing when they logged in, so the app picks it up after the Auth0
 * round-trip: "save" reopens Save, "save-links" reopens Save and then the links. Kept in this
 * tab's sessionStorage (it dies with the tab); read once
 */
export type LoginResume = 'save' | 'save-links'

const KEY = 'rideplanner:login-resume'

export function setLoginResume(resume: LoginResume) {
  try {
    sessionStorage.setItem(KEY, resume)
  } catch {
    // Storage blocked: the rider logs in, then taps Save again
  }
}

/** The pending resume, if any (left in place: takeLoginResume removes it) */
export function peekLoginResume(): LoginResume | null {
  try {
    const v = sessionStorage.getItem(KEY)
    return v === 'save' || v === 'save-links' ? v : null
  } catch {
    return null
  }
}

export function takeLoginResume(): LoginResume | null {
  const v = peekLoginResume()
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // Nothing to clean
  }
  return v
}

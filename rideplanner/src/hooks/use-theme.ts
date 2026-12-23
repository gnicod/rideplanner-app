import { useState, useEffect } from 'react'
import { SURFACE } from '../config/palette'

export type Theme = 'light' | 'dark'

export function plannerTheme(): Theme {
  return localStorage.getItem('theme') === 'light' ? 'light' : 'dark'
}

function applyTheme(theme: Theme) {
  if (theme === 'dark') {
    document.documentElement.classList.add('dark')
  } else {
    document.documentElement.classList.remove('dark')
  }
  // The phone status bar follows the app theme, not only the system one (index.html
  // ships a light and a dark meta for the first paint)
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.setAttribute('content', SURFACE[theme].bgMain)
  })
}

export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(plannerTheme)

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  const toggleTheme = () => {
    const next: Theme = theme === 'light' ? 'dark' : 'light'
    localStorage.setItem('theme', next)
    setThemeState(next)
  }

  return { theme, toggleTheme }
}

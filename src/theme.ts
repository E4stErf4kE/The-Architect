import { createContext, useEffect, useLayoutEffect, useState } from 'react'

export type Theme = 'light' | 'dark'
export const ThemeContext = createContext<Theme>('light')

function savedTheme() {
  try {
    const value = localStorage.getItem('theme')
    if (value === 'light' || value === 'dark') return value
  } catch {
    // Storage may be unavailable in a restricted browser.
  }
  return null
}

export function useTheme() {
  const [preference, setPreference] = useState<Theme | null>(savedTheme)
  const [media] = useState(() => window.matchMedia('(prefers-color-scheme: dark)'))
  const [systemDark, setSystemDark] = useState(media.matches)
  const theme = preference ?? (systemDark ? 'dark' : 'light')

  useEffect(() => {
    if (preference) return
    const sync = () => setSystemDark(media.matches)
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [media, preference])

  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setPreference(next)
    try {
      localStorage.setItem('theme', next)
    } catch {
      // Keep the in-memory choice for this session.
    }
  }

  return { theme, toggleTheme }
}

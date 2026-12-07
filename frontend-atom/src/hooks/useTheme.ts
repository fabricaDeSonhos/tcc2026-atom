import { useSyncExternalStore } from 'react'

import { getTheme, setTheme, subscribeToTheme, type ThemePreference } from '@/lib/theme'

/**
 * Preferência de tema (light/dark) com persistência em localStorage.
 * O tema inicial vem do script carregado pelo index.html. Os controles da
 * mesma aba observam a preferência compartilhada.
 */
export function useTheme(): { theme: ThemePreference; toggleTheme: () => void } {
  const theme = useSyncExternalStore(subscribeToTheme, getTheme)

  function toggleTheme(): void {
    setTheme(getTheme() === 'dark' ? 'light' : 'dark')
  }

  return { theme, toggleTheme }
}

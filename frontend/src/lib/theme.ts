/** 읽기 모드(밝게·세피아·어둡게·시스템)를 <html> 클래스로 반영한다. */

import { useEffect } from 'react'

import { useSettings, type LocalSettings } from './settings'

export function resolveTheme(mode: LocalSettings['readingMode'], systemDark: boolean): string {
  if (mode === 'system') return systemDark ? 'dark' : 'light'
  return mode
}

export function useTheme(): 'light' | 'dark' {
  const { readingMode, fontScale } = useSettings()
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-color-scheme: dark)')
    const apply = () => {
      const theme = resolveTheme(readingMode, query?.matches ?? false)
      document.documentElement.classList.toggle('dark', theme === 'dark')
      document.documentElement.classList.toggle('sepia', theme === 'sepia')
    }
    apply()
    query?.addEventListener('change', apply)
    return () => query?.removeEventListener('change', apply)
  }, [readingMode])
  useEffect(() => {
    document.documentElement.style.setProperty('--font-scale', String(fontScale))
  }, [fontScale])
  return readingMode === 'dark' ? 'dark' : 'light'
}

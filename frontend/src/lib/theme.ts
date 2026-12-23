/** 읽기 모드(밝게·세피아·어둡게·시스템)를 <html> 클래스로 반영한다. */

import { useEffect } from 'react'

import { useSettings, type LocalSettings } from './settings'

export function resolveTheme(mode: LocalSettings['readingMode'], systemDark: boolean): string {
  if (mode === 'system') return systemDark ? 'dark' : 'light'
  return mode
}

export function applyTheme(mode: LocalSettings['readingMode']): void {
  const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
  const theme = resolveTheme(mode, systemDark)
  document.documentElement.classList.toggle('dark', theme === 'dark')
  document.documentElement.classList.toggle('sepia', theme === 'sepia')
}

export function useTheme(): 'light' | 'dark' {
  const { readingMode, fontScale } = useSettings()
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-color-scheme: dark)')
    const apply = () => applyTheme(readingMode)
    apply()
    query?.addEventListener('change', apply)
    return () => query?.removeEventListener('change', apply)
  }, [readingMode])
  useEffect(() => {
    document.documentElement.style.setProperty('--font-scale', String(fontScale))
  }, [fontScale])
  return readingMode === 'dark' ? 'dark' : 'light'
}

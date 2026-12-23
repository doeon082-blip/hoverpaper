/** 화면 테마와 읽기 모양 설정을 <html>에 반영한다. */

import { useEffect } from 'react'

import { useSettings, type LocalSettings } from './settings'
import { THEME_CLASSES, THEMES, type ReadingMode, type Theme } from './themes'

export function resolveTheme(mode: ReadingMode, systemDark: boolean): Theme {
  if (mode === 'system') return systemDark ? 'dark' : 'light'
  return Object.hasOwn(THEMES, mode) ? mode : 'light'
}

export function applyTheme(mode: ReadingMode): void {
  const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
  const on: readonly string[] = THEMES[resolveTheme(mode, systemDark)].classes
  for (const name of THEME_CLASSES) document.documentElement.classList.toggle(name, on.includes(name))
}

const LEADING = { tight: '1.5', normal: '1.7', wide: '2.1' }
const WIDTH = { narrow: '34rem', normal: '72ch', wide: '100%' }

function applyReading(s: LocalSettings): void {
  const root = document.documentElement
  root.style.setProperty('--font-scale', String(s.fontScale))
  root.style.setProperty('--reader-leading', LEADING[s.lineGap])
  root.style.setProperty('--reader-width', WIDTH[s.bodyWidth])
  root.style.setProperty('--reader-font', s.bodyFont === 'sans' ? 'var(--font-sans)' : 'var(--font-serif)')
  root.classList.toggle('calm', s.reduceMotion)
}

/** 화면 테마를 적용하고, 토스트가 따를 밝기를 돌려준다. */
export function useTheme(): 'light' | 'dark' | 'system' {
  const settings = useSettings()
  const { readingMode } = settings
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-color-scheme: dark)')
    const apply = () => applyTheme(readingMode)
    apply()
    query?.addEventListener('change', apply)
    return () => query?.removeEventListener('change', apply)
  }, [readingMode])
  useEffect(() => applyReading(settings), [settings])
  if (readingMode === 'system') return 'system'
  return readingMode === 'dark' || readingMode === 'mono-dark' ? 'dark' : 'light'
}

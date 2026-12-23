/** 이 기기에만 두는 설정(localStorage). 서버에 보내지 않는다. */

import { useSyncExternalStore } from 'react'

import type { Level } from './types'

export interface LocalSettings {
  serverUrl: string
  token: string
  readingMode: 'light' | 'sepia' | 'dark' | 'system'
  fontScale: number
  highlight: 'both' | 'term' | 'english' | 'off'
  /** 반복해서 나오는 낱말에도 모두 밑줄. 기본은 처음만. */
  allUnderlines: boolean
  /** 분석이 끝나면 다음 섹션도 미리 분석. */
  prefetch: boolean
  level: Level
  onboarded: boolean
}

const KEY = 'hp.settings'
const DEFAULTS: LocalSettings = {
  serverUrl: '',
  token: '',
  readingMode: 'system',
  fontScale: 1,
  highlight: 'both',
  allUnderlines: false,
  prefetch: false,
  level: 'normal',
  onboarded: false,
}

let cache: LocalSettings | null = null
const listeners = new Set<() => void>()

export function getSettings(): LocalSettings {
  if (cache) return cache
  let stored: Partial<LocalSettings> = {}
  try {
    stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<LocalSettings>
  } catch {
    // 깨진 값은 버리고 기본값으로.
  }
  cache = { ...DEFAULTS, ...stored }
  return cache
}

export function updateSettings(patch: Partial<LocalSettings>): void {
  cache = { ...getSettings(), ...patch }
  try {
    localStorage.setItem(KEY, JSON.stringify(cache))
  } catch {
    // 저장 공간이 막힌 브라우저에서도 이번 실행 동안은 적용된다.
  }
  listeners.forEach((listener) => listener())
}

/** 테스트에서 저장된 값을 다시 읽게 한다. */
export function resetSettingsCache(): void {
  cache = null
}

export function useSettings(): LocalSettings {
  return useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, getSettings)
}

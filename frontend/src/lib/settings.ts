/** 이 기기에만 두는 설정(localStorage). 서버에 보내지 않는다. */

import { useSyncExternalStore } from 'react'

import type { PhoneChoice } from './phone/rules'
import { MODE_OPTIONS, type ReadingMode } from './themes'
import type { Level } from './types'

export interface LocalSettings {
  serverUrl: string
  token: string
  readingMode: ReadingMode
  fontScale: number
  highlight: 'both' | 'term' | 'english' | 'off'
  /** 반복해서 나오는 낱말에도 모두 밑줄. 기본은 처음만. */
  allUnderlines: boolean
  /** 분석이 끝나면 다음 섹션도 미리 분석. */
  prefetch: boolean
  level: Level
  onboarded: boolean
  lineGap: 'tight' | 'normal' | 'wide'
  bodyFont: 'serif' | 'sans'
  bodyWidth: 'narrow' | 'normal' | 'wide'
  /** 읽어 주는 빠르기(1이 보통). */
  speechRate: 0.75 | 1 | 1.25
  /** 짝 맞추기 한 판의 낱말 수. */
  pairs: 3 | 5 | 7
  reduceMotion: boolean
  /** 맥이 없을 때 폰 모델로 낱말 뜻 보기(안드로이드). 받기 전에는 꺼져 있다. */
  phoneModel: boolean
  phoneChoice: PhoneChoice
  /** 받은 모델 파일 경로. 비었으면 안 받았다. */
  phonePath: string
  /** 공부 리포트를 받을 메일 주소. 이 기기에만 둔다. */
  mailTo: string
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
  lineGap: 'normal',
  bodyFont: 'serif',
  bodyWidth: 'normal',
  speechRate: 1,
  pairs: 5,
  reduceMotion: false,
  phoneModel: false,
  phoneChoice: 'e2b',
  phonePath: '',
  mailTo: '',
}

/** 고를 수 있는 값. 저장된 값이 여기 없으면 기본값으로 돌린다. */
const ALLOWED: { [K in keyof LocalSettings]?: readonly LocalSettings[K][] } = {
  readingMode: MODE_OPTIONS.map(([mode]) => mode),
  highlight: ['both', 'term', 'english', 'off'],
  level: ['easy', 'normal', 'deep'],
  lineGap: ['tight', 'normal', 'wide'],
  bodyFont: ['serif', 'sans'],
  bodyWidth: ['narrow', 'normal', 'wide'],
  speechRate: [0.75, 1, 1.25],
  pairs: [3, 5, 7],
  phoneChoice: ['e2b', 'e4b'],
}

/** 손으로 고쳤거나 옛 버전이 남긴 이상한 값에도 앱이 켜지게 종류와 범위를 확인한다. */
function sanitize(stored: unknown): LocalSettings {
  const out: Record<string, unknown> = { ...DEFAULTS }
  if (stored && typeof stored === 'object') {
    for (const [key, value] of Object.entries(stored)) {
      const fallback = DEFAULTS[key as keyof LocalSettings]
      if (!Object.hasOwn(DEFAULTS, key) || typeof value !== typeof fallback) continue
      const allowed = ALLOWED[key as keyof LocalSettings] as readonly unknown[] | undefined
      if (!allowed || allowed.includes(value)) out[key] = value
    }
  }
  const scale = out.fontScale as number
  out.fontScale = Number.isFinite(scale) ? Math.min(1.5, Math.max(0.8, scale)) : 1
  return out as unknown as LocalSettings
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
  cache = sanitize(stored)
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

/** 화면·읽기 설정만 처음으로. 서버 연결·토큰·받은 폰 모델은 그대로 둔다. */
export function resetLookSettings(): void {
  const { serverUrl, token, onboarded, phoneModel, phoneChoice, phonePath } = getSettings()
  updateSettings({ ...DEFAULTS, serverUrl, token, onboarded, phoneModel, phoneChoice, phonePath })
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

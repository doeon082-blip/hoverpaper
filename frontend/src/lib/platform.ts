/** 실행 환경 구분은 여기 한 곳에서만. */

import type { Incoming } from './incoming'

export type Platform = 'tauri' | 'capacitor' | 'web'

interface NativeGlobals {
  __TAURI_INTERNALS__?: unknown
  Capacitor?: { isNativePlatform?: () => boolean }
}

export function getPlatform(): Platform {
  const scope = globalThis as unknown as NativeGlobals
  if (scope.__TAURI_INTERNALS__) return 'tauri'
  if (scope.Capacitor?.isNativePlatform?.()) return 'capacitor'
  return 'web'
}

/** 서버 주소의 기본값. 맥 서버가 화면까지 주는 경우(아이패드 브라우저)는 같은 주소를 쓴다. */
export function defaultServerUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL as string | undefined
  if (configured) return configured
  if (getPlatform() === 'web' && import.meta.env.PROD) return globalThis.location.origin
  return 'http://localhost:8000'
}

/** hover가 안 되는 기기(폰·태블릿)는 설명을 아래 시트로 보여 준다. */
export function isTouchFirst(): boolean {
  return globalThis.matchMedia?.('(hover: none)').matches ?? false
}

/** 다른 앱에서 연 파일·공유한 링크를 받는다. 브라우저에는 그런 통로가 없다. */
export async function connectNative(onItem: (item: Incoming) => void): Promise<() => void> {
  if (getPlatform() === 'tauri') return (await import('./native/tauri')).connect(onItem)
  if (getPlatform() === 'capacitor') return (await import('./native/capacitor')).connect(onItem)
  return () => {}
}

/** 안드로이드 앱의 WebView에는 음성 합성이 없어 네이티브 플러그인을 쓴다. 그 밖에는 null(브라우저 음성). */
export function nativeSpeech(): (() => Promise<typeof import('./native/speech')>) | null {
  return getPlatform() === 'capacitor' ? () => import('./native/speech') : null
}

export interface AppUpdate {
  version: string
  install: () => Promise<void>
}

/** 새 버전이 있으면 설치 방법과 함께. 브라우저는 열 때마다 최신이라 항상 null. */
export async function checkForUpdate(): Promise<AppUpdate | null> {
  if (getPlatform() === 'tauri') return (await import('./native/tauri')).checkUpdate()
  if (getPlatform() === 'capacitor') return (await import('./native/capacitor')).checkUpdate()
  return null
}

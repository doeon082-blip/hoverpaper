/** 실행 환경 구분은 여기 한 곳에서만. */

import type { Incoming } from './incoming'
import { isLoopbackUrl } from './network'

export type Platform = 'tauri' | 'capacitor' | 'web'

/** 서버 없이 도는 공개 체험판 빌드(lib/demo). */
export const DEMO = import.meta.env.VITE_APP_MODE === 'demo'
/** 보통 빌드에는 체험판 코드와 예시 자료가 아예 안 들어가게 여기서 갈라 둔다. */
export const loadDemo =
  import.meta.env.VITE_APP_MODE === 'demo' ? () => import('./demo/install') : null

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
  if (DEMO) return 'https://demo.invalid'
  const configured = import.meta.env.VITE_API_BASE_URL as string | undefined
  if (getPlatform() === 'web' && import.meta.env.PROD) {
    const here = globalThis.location.origin
    // 다른 기기에서 연 화면에서 localhost는 그 기기 자신이라, 빌드에 적힌 값을 쓰면 안 된다.
    if (!configured || (isLoopbackUrl(configured) && !isLoopbackUrl(here))) return here
  }
  return configured || 'http://localhost:8000'
}

/** 기기 목록에 보일 이름. 아이패드 Safari는 자기를 Mac이라고 해서 터치로 가른다. */
export function deviceName(): string {
  const found = navigator.userAgent.match(/iPad|iPhone|Android|Windows|Mac/)?.[0] ?? '새 기기'
  return found === 'Mac' && navigator.maxTouchPoints > 1 ? 'iPad' : found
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

/** 파일을 저장하고 어디 뒀는지 알려 준다. 브라우저는 내려받기 표시가 있어 알림이 없다(null). */
export async function saveFile(blob: Blob, name: string): Promise<string | null> {
  // 안드로이드 WebView는 링크 내려받기가 안 돼서 앱이 직접 쓴다.
  if (getPlatform() === 'capacitor') return (await import('./native/capacitor')).saveFile(blob, name)
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  // 데스크톱 앱은 Rust(lib.rs)가 다운로드 폴더에 받고, 끝난 결과를 알려 준다.
  if (getPlatform() === 'tauri') return (await import('./native/tauri')).download(link)
  link.click()
  // 바로 지우면 일부 브라우저는 내려받기를 놓친다.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  return null
}

/** 메일 앱을 연다. 데스크톱 앱의 웹뷰는 mailto 링크를 못 열어 Rust(lib.rs)가 연다. */
export async function openMail(url: string): Promise<void> {
  if (getPlatform() === 'tauri') return (await import('./native/tauri')).openMail(url)
  window.location.assign(url)
}

/** 안드로이드 WebView는 window.print가 아무 일도 하지 않는다. */
export const canPrint = (): boolean => getPlatform() !== 'capacitor'

/** 설치판만 새 버전을 확인한다. 브라우저는 열 때마다 최신이다. */
export const canUpdate = (): boolean => getPlatform() !== 'web'

/** 폰 안 모델은 안드로이드 앱에서만. 코드는 @/lib/phone/model을 필요할 때 불러온다. */
export const canUsePhoneModel = (): boolean => getPlatform() === 'capacitor'

/** 안드로이드 앱의 WebView에는 음성 합성이 없어 네이티브 플러그인을 쓴다. 그 밖에는 null(브라우저 음성). */
export function nativeSpeech(): (() => Promise<typeof import('./native/speech')>) | null {
  return getPlatform() === 'capacitor' ? () => import('./native/speech') : null
}

export interface AppUpdate {
  version: string
  install: () => Promise<void>
}

/** 폰·태블릿 앱은 맥 서버가 될 수 없다. 기기 연결 코드를 만드는 칸은 컴퓨터에서만 보인다. */
export const canHostDevices = (): boolean => getPlatform() !== 'capacitor'

/** 설치판은 서버 주소를 바꿀 수 있다. 브라우저는 화면을 준 서버를 쓴다. */
export const canChangeServer = (): boolean => getPlatform() !== 'web'

/** 새 버전이 있으면 설치 방법과 함께. 브라우저는 열 때마다 최신이라 항상 null. */
export async function checkForUpdate(): Promise<AppUpdate | null> {
  if (getPlatform() === 'tauri') return (await import('./native/tauri')).checkUpdate()
  if (getPlatform() === 'capacitor') return (await import('./native/capacitor')).checkUpdate()
  return null
}

/** 실행 환경 구분은 여기 한 곳에서만. */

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

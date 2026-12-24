/** 클라우드 모드 로그인(Supabase). 데이터는 전부 백엔드를 거치고 여기서는 토큰만 받는다.
 * 라이브러리가 무거워서(gzip 약 60KB) 클라우드 서버에 붙었을 때만 불러온다. */

import { createClient, type AuthError, type SupabaseClient } from '@supabase/supabase-js'

import { setUnauthorizedHandler } from './api'
import { updateSettings } from './settings'

export type SessionState = 'signed-in' | 'signed-out' | 'unconfigured'

let client: SupabaseClient | null = null

/** 빌드에 프로젝트 주소와 공개 키가 없으면 null. 서버가 알려 주는 주소는 믿지 않는다(비밀번호를 보낼 곳이라). */
function supabase(): SupabaseClient | null {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
  if (!url || !key) return null
  // 메일 링크·소셜 로그인은 쓰지 않으니 주소를 뒤져 보지 않는다.
  client ??= createClient(url, key, { auth: { detectSessionInUrl: false } })
  return client
}

/** 로그인 상태를 지켜보고, 토큰을 설정에 옮긴다(api.ts와 동기화가 거기서 읽는다). */
export function watchSession(onState: (state: SessionState) => void): () => void {
  const found = supabase()
  if (!found) {
    onState('unconfigured')
    return () => {}
  }
  // 서버가 토큰을 거절하면 새로 받아 본다. 로그인이 풀렸으면 아래에 SIGNED_OUT이 온다.
  setUnauthorizedHandler(() => void found.auth.refreshSession())
  const { data } = found.auth.onAuthStateChange((_event, session) => {
    // 이 안에서 다른 supabase 함수를 부르면 멈출 수 있다(라이브러리 주의 사항). 토큰만 옮긴다.
    updateSettings({ token: session?.access_token ?? '' })
    onState(session ? 'signed-in' : 'signed-out')
  })
  return () => {
    data.subscription.unsubscribe()
    setUnauthorizedHandler(null)
  }
}

function loginMessage(error: AuthError): string {
  if (error.code === 'invalid_credentials') return '이메일이나 비밀번호가 맞지 않아요.'
  if (error.code === 'email_not_confirmed') return '이메일 확인이 필요해요. 받은 메일의 링크를 눌러 주세요.'
  if (!error.status) return '로그인 서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.'
  return '로그인하지 못했어요. 잠시 뒤 다시 해 주세요.'
}

/** 성공하면 null, 아니면 보여 줄 문구. */
export async function signIn(email: string, password: string): Promise<string | null> {
  const found = supabase()
  if (!found) return '이 앱에는 로그인 설정이 들어 있지 않아요.'
  const { error } = await found.auth.signInWithPassword({ email, password })
  return error ? loginMessage(error) : null
}

/** 이 기기에서만 로그아웃한다. 인터넷이 없어도 된다. */
export async function signOut(): Promise<void> {
  await supabase()?.auth.signOut({ scope: 'local' })
}

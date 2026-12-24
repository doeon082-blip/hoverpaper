/** 클라우드 모드 서버에 붙어 있으면 로그인 상태를 지켜본다. 로컬 모드는 'off'. */

import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import type { SessionState } from '@/lib/cloudAuth'

/** 'checking'은 아직 모름: 저장된 토큰으로 화면을 그대로 보여 준다. */
export type CloudAuth = SessionState | 'off' | 'checking'

export function useCloudAuth(active: boolean): CloudAuth {
  const client = useQueryClient()
  const [state, setState] = useState<CloudAuth>('checking')

  useEffect(() => {
    if (!active) return
    let stop: (() => void) | undefined
    let cancelled = false
    let before: CloudAuth = 'checking'
    void import('@/lib/cloudAuth').then(({ watchSession }) => {
      if (cancelled) return
      stop = watchSession((next) => {
        if (next === before) return // 토큰 갱신은 상태가 그대로다.
        before = next
        if (next === 'signed-out') {
          // 다음 로그인 때 앞 사람의 화면이 비치지 않게 받아 둔 것을 버린다.
          client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'health' })
        }
        if (next === 'signed-in') {
          // 새 토큰으로 다시 받는다. health까지 비우면 로그인 상태가 초기화돼 되풀이된다.
          void client.invalidateQueries()
          void import('@/sync/engine').then((engine) => engine.syncNow())
        }
        setState(next)
      })
    })
    return () => {
      cancelled = true
      stop?.()
    }
  }, [active, client])

  return active ? state : 'off'
}

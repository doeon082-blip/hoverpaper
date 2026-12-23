/** 연결에 성공하면 새 토큰으로 화면과 기기 저장소를 바로 다시 채운다. */

import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'

import { errorMessage } from '@/lib/messages'
import { joinWithCode } from '@/lib/pairing'

export function usePairing(): (code: string) => Promise<boolean> {
  const client = useQueryClient()
  return useCallback(
    async (code: string) => {
      // 알림 라이브러리는 첫 화면에 싣지 않고 쓸 때 받는다.
      const { toast } = await import('sonner')
      try {
        await joinWithCode(code)
      } catch (error) {
        toast(errorMessage(error))
        return false
      }
      toast('연결했어요.')
      void client.resetQueries()
      void import('@/sync/engine').then((engine) => engine.syncNow())
      return true
    },
    [client],
  )
}

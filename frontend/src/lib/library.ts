/** 논문 목록 읽기. 홈과 리포트가 같이 쓴다. */

import { api, ApiError } from './api'
import type { PaperSummary } from './types'

/** 맥이 꺼져 있으면 마지막으로 받은 목록을 보여 준다. 아직 못 올린 PDF는 항상 맨 앞에. */
export async function loadLibrary(): Promise<PaperSummary[]> {
  try {
    const list = await api.listPapers()
    const store = await import('@/sync/db')
    void store.cacheList(list)
    return [...(await store.localSummaries()), ...list]
  } catch (error) {
    if (error instanceof ApiError && error.code === 'OFFLINE') {
      const store = await import('@/sync/db')
      const local = await store.localSummaries()
      const cached = await store.cachedList()
      if (cached || local.length > 0) return [...local, ...(cached ?? [])]
    }
    throw error
  }
}

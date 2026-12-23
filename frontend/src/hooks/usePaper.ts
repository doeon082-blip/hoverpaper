/** 논문 본문. 받은 것은 이 기기에 담아 두고, 맥이 꺼져 있으면 그것을 보여 준다. */

import { useQuery } from '@tanstack/react-query'

import { api, ApiError } from '@/lib/api'
import type { Paper } from '@/lib/types'
import { db } from '@/sync/db'

export async function loadPaper(id: string): Promise<Paper> {
  try {
    const paper = await api.getPaper(id)
    await db.papers.put(paper)
    return paper
  } catch (error) {
    if (error instanceof ApiError && error.code === 'OFFLINE') {
      const cached = await db.papers.get(id)
      if (cached) return cached
    }
    throw error
  }
}

export function usePaper(id: string) {
  return useQuery({ queryKey: ['paper', id], queryFn: () => loadPaper(id), retry: false })
}

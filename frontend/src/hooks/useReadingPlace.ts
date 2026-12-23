/** 이어 읽기(읽던 섹션)와 진도. 다른 기기에서 열어도 같은 곳에서 시작한다. */

import { useCallback, useEffect, useState } from 'react'

import { db } from '@/sync/db'
import { write } from '@/sync/outbox'

export const READ_AFTER_MS = 5_000

export function useReadingPlace(paperId: string, count: number) {
  const [idx, setIdx] = useState<number | null>(null)

  useEffect(() => {
    if (count === 0) return
    let stale = false
    void db.rows.get(['reading_position', paperId]).then((found) => {
      const saved = Number(found?.row.section_idx ?? 0)
      if (!stale) setIdx((current) => current ?? Math.min(Math.max(saved, 0), count - 1))
    })
    return () => {
      stale = true
    }
  }, [paperId, count])

  // 잠깐 스쳐 간 섹션은 읽은 것으로 치지 않는다.
  useEffect(() => {
    if (idx === null) return
    const timer = setTimeout(() => {
      void write('reading_progress', {
        paper_id: paperId,
        section_idx: idx,
        read_at: new Date().toISOString(),
      })
    }, READ_AFTER_MS)
    return () => clearTimeout(timer)
  }, [paperId, idx])

  const go = useCallback(
    (next: number) => {
      if (next < 0 || next >= count) return
      setIdx(next)
      void write('reading_position', { paper_id: paperId, section_idx: next, page: null, scroll: 0 })
      window.scrollTo?.({ top: 0 })
    },
    [paperId, count],
  )

  return { idx: idx ?? 0, ready: idx !== null, go }
}

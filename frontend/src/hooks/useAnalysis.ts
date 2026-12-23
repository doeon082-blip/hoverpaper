/** 섹션 해설의 상태: 없음 → 분석 중 → 완료. 맥이 꺼져 있으면 대기열에 담는다. */

import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { api, ApiError } from '@/lib/api'
import { errorMessage, MESSAGES } from '@/lib/messages'
import type { Level, SectionAnalysis } from '@/lib/types'
import { useLive } from '@/lib/useLive'
import { analysisKey, db } from '@/sync/db'
import { refreshCounts } from '@/sync/engine'

export const ANALYSIS_TIMEOUT_MS = 120_000

function omit<T>(record: Record<string, T>, key: string): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([name]) => name !== key))
}

export interface AnalysisState {
  analysis: SectionAnalysis | undefined
  status: 'none' | 'running' | 'queued' | 'done' | 'error'
  error: string | null
  run: (force?: boolean) => Promise<void>
  cancel: () => void
}

export function useAnalysis(
  paperId: string,
  idx: number,
  level: Level,
  onServer: boolean,
): AnalysisState {
  const key = analysisKey(paperId, idx, level)
  const analysis = useLive(
    async () => (await db.analyses.get(key))?.analysis,
    [key],
    undefined as SectionAnalysis | undefined,
  )
  const queued = useLive(async () => Boolean(await db.pending.get(key)), [key], false)
  // 분석 중·오류는 섹션마다 따로 기억한다. 다른 섹션을 읽는 동안에도 계속 돈다.
  const [running, setRunning] = useState<Record<string, boolean>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const controllers = useRef(new Map<string, AbortController>())

  // 서버에 이미 해설이 있으면 모델을 부르지 않고 가져온다.
  useEffect(() => {
    if (!onServer) return
    let stale = false
    void (async () => {
      if (await db.analyses.get(key)) return
      try {
        const found = await api.cachedAnalysis(paperId, idx, level)
        if (!stale) await db.analyses.put({ key, analysis: found })
      } catch {
        // 이 난이도로는 없거나 연결이 안 됨. '분석' 버튼이 보인다.
      }
    })()
    return () => {
      stale = true
    }
  }, [key, onServer, paperId, idx, level])

  const run = useCallback(
    async (force = false) => {
      if (controllers.current.has(key)) return
      const controller = new AbortController()
      controllers.current.set(key, controller)
      const timer = setTimeout(() => controller.abort('timeout'), ANALYSIS_TIMEOUT_MS)
      setRunning((r) => ({ ...r, [key]: true }))
      setErrors((e) => omit(e, key))
      try {
        const result = await api.analyze(paperId, idx, level, force, controller.signal)
        await db.analyses.put({ key, analysis: result })
        await db.pending.delete(key)
      } catch (error) {
        if (error instanceof ApiError && error.code === 'OFFLINE') {
          await db.pending.put({ key, paper_id: paperId, idx, level })
          toast('맥 연결 안 됨. 분석 대기에 담았어요.')
        } else if (controller.signal.reason === 'timeout') {
          setErrors((e) => ({ ...e, [key]: MESSAGES.TIMEOUT }))
        } else if (!controller.signal.aborted) {
          setErrors((e) => ({ ...e, [key]: errorMessage(error) }))
        }
      } finally {
        clearTimeout(timer)
        controllers.current.delete(key)
        setRunning((r) => omit(r, key))
        await refreshCounts()
      }
    },
    [key, paperId, idx, level],
  )

  const cancel = useCallback(() => controllers.current.get(key)?.abort('user'), [key])

  const status = running[key]
    ? 'running'
    : errors[key]
      ? 'error'
      : analysis
        ? 'done'
        : queued
          ? 'queued'
          : 'none'
  return { analysis, status, error: errors[key] ?? null, run, cancel }
}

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

const SECONDS_KEY = 'hp.analysisSeconds'

/** 이 기기에서 분석이 보통 몇 초 걸렸는지. 처음에는 모른다. */
export function typicalSeconds(): number | null {
  return Number(localStorage.getItem(SECONDS_KEY)) || null
}

function rememberSeconds(seconds: number): void {
  if (seconds < 3) return // 저장해 둔 답이 바로 온 경우
  const before = typicalSeconds()
  localStorage.setItem(SECONDS_KEY, String(Math.round(before ? (before * 2 + seconds) / 3 : seconds)))
}

function omit<T>(record: Record<string, T>, key: string): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([name]) => name !== key))
}

export interface AnalysisState {
  analysis: SectionAnalysis | undefined
  status: 'none' | 'running' | 'queued' | 'done' | 'error'
  error: string | null
  run: (force?: boolean) => Promise<void>
  /** 뒤에서 조용히 분석(다음 섹션 미리). 이미 있으면 아무것도 안 한다. */
  prefetch: (at: number) => Promise<void>
  /** '모든 섹션 분석'용: 없으면 분석하고, 실패하면 그 이유를 돌려준다(지난 실패와 상관없이 다시). */
  ensure: (at: number) => Promise<unknown>
  cancel: () => void
}

export function useAnalysis(
  paperId: string,
  idx: number,
  level: Level,
  onServer: boolean,
  /** 다른 섹션을 읽는 동안 분석이 끝나면. */
  onDoneElsewhere?: (at: number) => void,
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
  const shown = useRef(key)
  useEffect(() => {
    shown.current = key
  }, [key])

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

  const analyze = useCallback(
    async (at: number, force: boolean, quiet: boolean): Promise<unknown> => {
      const target = analysisKey(paperId, at, level)
      if (controllers.current.has(target)) return null
      const controller = new AbortController()
      controllers.current.set(target, controller)
      const timer = setTimeout(() => controller.abort('timeout'), ANALYSIS_TIMEOUT_MS)
      const started = Date.now()
      setRunning((r) => ({ ...r, [target]: true }))
      setErrors((e) => omit(e, target))
      try {
        const result = await api.analyze(paperId, at, level, force, controller.signal)
        await db.analyses.put({ key: target, analysis: result })
        await db.pending.delete(target)
        rememberSeconds((Date.now() - started) / 1000)
        if (!quiet && shown.current !== target) onDoneElsewhere?.(at)
        return null
      } catch (error) {
        // 뒤에서 하는 분석은 화면에 띄우지 않고 이유만 돌려준다. 그 섹션을 열면 '분석' 버튼이 있다.
        if (quiet) return error
        if (error instanceof ApiError && error.code === 'OFFLINE') {
          await db.pending.put({ key: target, paper_id: paperId, idx: at, level })
          toast('맥 연결 안 됨. 분석 대기에 담았어요.')
        } else if (controller.signal.reason === 'timeout') {
          setErrors((e) => ({ ...e, [target]: MESSAGES.TIMEOUT }))
        } else if (!controller.signal.aborted) {
          setErrors((e) => ({ ...e, [target]: errorMessage(error) }))
        }
        return error
      } finally {
        clearTimeout(timer)
        controllers.current.delete(target)
        setRunning((r) => omit(r, target))
        await refreshCounts()
      }
    },
    [paperId, level, onDoneElsewhere],
  )

  const run = useCallback(
    async (force = false) => void (await analyze(idx, force, false)),
    [analyze, idx],
  )

  // 실패한 미리 분석을 화면이 다시 그려질 때마다 되풀이하지 않게 한 번만 해 본다.
  const prefetched = useRef(new Set<string>())
  const prefetch = useCallback(
    async (at: number) => {
      const target = analysisKey(paperId, at, level)
      if (prefetched.current.has(target)) return
      prefetched.current.add(target)
      if (await db.analyses.get(target)) return
      await analyze(at, false, true)
    },
    [analyze, paperId, level],
  )

  const ensure = useCallback(
    async (at: number) => {
      if (await db.analyses.get(analysisKey(paperId, at, level))) return null
      return analyze(at, false, true)
    },
    [analyze, paperId, level],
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
  return { analysis, status, error: errors[key] ?? null, run, prefetch, ensure, cancel }
}

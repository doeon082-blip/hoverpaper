/** 논문 전체: 모든 섹션을 차례로 분석하거나, 전체를 한 번에 훑는다. */

import { useState } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { ApiError } from '@/lib/api'
import { errorMessage } from '@/lib/messages'
import { speakable } from '@/lib/speak'
import type { Paper } from '@/lib/types'

/** 맥·모델·하루 상한 문제는 남은 섹션도 똑같이 실패하므로 거기서 멈춘다. */
const STOP = new Set(['OFFLINE', 'UNAUTHORIZED', 'REMOTE_OFF', 'NOT_PRIVATE', 'DAILY_LIMIT', 'LLM_UNAVAILABLE'])

export function WholePaper({
  paper,
  canAnalyze,
  analyze,
}: {
  paper: Paper
  canAnalyze: boolean
  /** 실패하면 그 이유를 돌려준다. */
  analyze: (idx: number) => Promise<unknown>
}) {
  const [progress, setProgress] = useState<{ done: number; message: string } | null>(null)
  const total = paper.sections.length
  const running = progress !== null && !progress.message

  const all = async () => {
    let done = 0
    let failed = 0
    setProgress({ done, message: '' })
    // 모델은 한 번에 하나씩. 한 섹션만의 실패는 건너뛰고 끝에 알린다.
    for (const section of paper.sections) {
      const error = await analyze(section.idx)
      if (error instanceof ApiError && STOP.has(error.code)) {
        setProgress({ done, message: errorMessage(error) })
        return
      }
      if (error) failed += 1
      setProgress({ done: ++done, message: '' })
    }
    const missed = `${failed}개 섹션은 분석하지 못했어요. 그 섹션에서 다시 눌러 주세요.`
    setProgress({ done, message: failed ? missed : '끝까지 훑었어요.' })
  }
  const text = paper.sections.map((s) => `# ${s.heading}\n${speakable(s.markdown)}`).join('\n')

  return (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <Button asChild size="sm" variant="outline">
        <Link to="/scan" state={{ text, title: paper.title }}>
          전체 훑기
        </Link>
      </Button>
      {canAnalyze && total > 1 && (
        <Button size="sm" variant="outline" disabled={running} onClick={() => void all()}>
          모든 섹션 분석
        </Button>
      )}
      {progress && (
        <span role="status" className="text-sm text-muted-foreground">
          {progress.message || `${total}개 중 ${progress.done}개 분석함…`}
        </span>
      )}
    </div>
  )
}

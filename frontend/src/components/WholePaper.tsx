/** 논문 전체: 모든 섹션을 차례로 분석하거나, 전체를 한 번에 훑는다. */

import { useState } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { speakable } from '@/lib/speak'
import type { Paper } from '@/lib/types'

export function WholePaper({
  paper,
  canAnalyze,
  analyze,
}: {
  paper: Paper
  canAnalyze: boolean
  analyze: (idx: number) => Promise<void>
}) {
  const [done, setDone] = useState<number | null>(null)
  const total = paper.sections.length
  const running = done !== null && done < total

  const all = async () => {
    setDone(0)
    // 모델은 한 번에 하나씩. 실패한 섹션은 건너뛰고, 그 섹션을 열면 다시 누를 수 있다.
    for (const [n, section] of paper.sections.entries()) {
      await analyze(section.idx)
      setDone(n + 1)
    }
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
      {done !== null && (
        <span role="status" className="text-sm text-muted-foreground">
          {running ? `${total}개 중 ${done}개 분석함…` : '끝까지 훑었어요.'}
        </span>
      )}
    </div>
  )
}

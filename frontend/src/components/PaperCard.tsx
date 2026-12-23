import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { DEMO } from '@/lib/platform'
import type { PaperSummary } from '@/lib/types'

export function PaperCard({
  paper,
  onRemove,
}: {
  paper: PaperSummary
  onRemove: (paper: PaperSummary) => void
}) {
  const percent = paper.section_count
    ? Math.round((paper.read_count / paper.section_count) * 100)
    : 0
  const read = paper.last_read_at
    ? `${new Date(paper.last_read_at).toLocaleDateString('ko-KR')} 읽음`
    : '아직 안 읽음'
  // 버튼은 링크 안에 넣을 수 없어 카드 위에 겹쳐 둔다.
  return (
    <div className="relative">
      <Link to={`/papers/${paper.id}`} className="block h-full rounded-xl focus-visible:ring-3">
        <Card className="h-full gap-3 p-4 pb-14 hover:bg-muted/50">
          <h3 className="line-clamp-2 text-base font-semibold">{paper.title}</h3>
          {paper.authors[0] && (
            <p className="text-sm text-muted-foreground">{paper.authors[0]}</p>
          )}
          <div className="flex items-center justify-between text-sm">
            <Badge variant="secondary">{paper.source_kind === 'arxiv' ? 'arXiv' : 'PDF'}</Badge>
            <span className="text-muted-foreground">{read}</span>
          </div>
          <Progress value={percent} aria-label={`진도 ${percent}%`} />
          {paper.section_count > 0 && (
            <p className="text-sm text-muted-foreground">
              {paper.section_count}개 섹션 중 {paper.read_count}개 읽음
            </p>
          )}
        </Card>
      </Link>
      {!DEMO && (
        <Button
          variant="ghost"
          size="sm"
          className="absolute right-2 bottom-2 h-9 text-muted-foreground"
          aria-label={`${paper.title} 목록에서 빼기`}
          onClick={() => onRemove(paper)}
        >
          빼기
        </Button>
      )}
    </div>
  )
}

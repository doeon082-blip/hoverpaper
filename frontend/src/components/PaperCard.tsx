import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import type { PaperSummary } from '@/lib/types'

export function PaperCard({ paper }: { paper: PaperSummary }) {
  const percent = paper.section_count
    ? Math.round((paper.read_count / paper.section_count) * 100)
    : 0
  const read = paper.last_read_at
    ? `${new Date(paper.last_read_at).toLocaleDateString('ko-KR')} 읽음`
    : '아직 안 읽음'
  return (
    <Link to={`/papers/${paper.id}`} className="rounded-xl focus-visible:ring-3">
      <Card className="h-full gap-3 p-4 hover:bg-muted/50">
        <h3 className="line-clamp-2 text-base font-semibold">{paper.title}</h3>
        <p className="text-sm text-muted-foreground">{paper.authors[0] ?? '저자 미상'}</p>
        <div className="flex items-center justify-between text-sm">
          <Badge variant="secondary">{paper.source_kind === 'arxiv' ? 'arXiv' : 'PDF'}</Badge>
          <span className="text-muted-foreground">{read}</span>
        </div>
        <Progress value={percent} aria-label={`진도 ${percent}%`} />
      </Card>
    </Link>
  )
}

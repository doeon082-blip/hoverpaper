import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { DEMO } from '@/lib/platform'
import type { PaperSummary } from '@/lib/types'

const FLAGS = ['bg-pink-400', 'bg-blue-400', 'bg-orange-400', 'bg-emerald-400', 'bg-violet-400']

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
  // 견출지 색은 논문마다 늘 같게(제목으로 고른다). 색은 꾸밈일 뿐 뜻은 없다.
  const flag = [...paper.title].reduce((sum, c) => sum + c.charCodeAt(0), 0) % FLAGS.length
  // 버튼은 링크 안에 넣을 수 없어 카드 위에 겹쳐 둔다.
  return (
    <div className="relative transition-transform hover:-translate-y-0.5">
      <Link to={`/papers/${paper.id}`} className="block h-full rounded-xl focus-visible:ring-3">
        <Card className="hp-sheet h-full gap-3 p-4 pb-14">
          <h3 className="hp-title line-clamp-3 text-lg leading-snug font-semibold">{paper.title}</h3>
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
      <span aria-hidden className={`hp-flag top-4 ${FLAGS[flag]}`} />
      <span aria-hidden className={`hp-flag top-12 ${FLAGS[(flag + 2) % FLAGS.length]}`} />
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

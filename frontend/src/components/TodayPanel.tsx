/** 홈의 "오늘 할 일": 이어 읽을 논문 하나와 복습할 카드 수. 뭘 눌러야 할지 바로 보이게. */

import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import type { PaperSummary } from '@/lib/types'

export default function TodayPanel({ papers }: { papers: PaperSummary[] }) {
  // 맥이 꺼져 있으면 복습 줄만 빠진다.
  const due = useQuery({ queryKey: ['due-count'], queryFn: api.dueCards, retry: false })
  // 읽던 것이 먼저다. 방금 넣은 안 읽은 논문이 '이어 읽기'를 가로채지 않게.
  const recent = [...papers].sort(
    (a, b) =>
      (b.last_read_at ?? '').localeCompare(a.last_read_at ?? '') ||
      b.added_at.localeCompare(a.added_at),
  )[0]
  const count = due.data?.length
  return (
    <section aria-label="오늘 할 일" className="grid gap-3 sm:grid-cols-2">
      <div className="flex items-center justify-between gap-3 rounded-xl border bg-muted/50 p-4">
        <div className="min-w-0">
          <p className="font-semibold">{recent.last_read_at ? '이어 읽기' : '읽기 시작'}</p>
          <p className="truncate text-sm text-muted-foreground">{recent.title}</p>
        </div>
        <Button asChild>
          <Link to={`/papers/${recent.id}`}>읽기</Link>
        </Button>
      </div>
      {count !== undefined && (
        <div className="flex items-center justify-between gap-3 rounded-xl border bg-muted/50 p-4">
          <div>
            <p className="font-semibold">
              {count > 0 ? `복습할 카드 ${count}장` : '오늘 복습은 끝'}
            </p>
            <p className="text-sm text-muted-foreground">
              {count > 0 ? '잊기 전에 다시 떠올려요.' : '읽다가 ‘몰라’를 누르면 여기에 쌓여요.'}
            </p>
          </div>
          {count > 0 && (
            <Button asChild variant="outline">
              <Link to="/review">복습하기</Link>
            </Button>
          )}
        </div>
      )}
    </section>
  )
}

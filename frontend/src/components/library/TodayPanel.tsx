/** 홈의 "오늘 할 일": 이어 읽기, 복습, 놀이 세 가지 중 하나를 바로 누르게. */

import { useQuery } from '@tanstack/react-query'
import { BookOpen, ClipboardList, Flame, Gamepad2, RotateCcw } from 'lucide-react'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import type { PaperSummary } from '@/lib/types'

const TILE = 'hp-sheet flex min-w-0 flex-col items-start gap-2 rounded-lg border p-4'

export default function TodayPanel({ papers }: { papers: PaperSummary[] }) {
  // 맥이 꺼져 있으면 복습·기록 줄만 빠진다.
  const due = useQuery({ queryKey: ['due-count'], queryFn: api.dueCards, retry: false })
  const stats = useQuery({ queryKey: ['stats'], queryFn: api.studyStats, retry: false })
  // 읽던 것이 먼저다. 방금 넣은 안 읽은 논문이 '이어 읽기'를 가로채지 않게.
  const recent = [...papers].sort(
    (a, b) =>
      (b.last_read_at ?? '').localeCompare(a.last_read_at ?? '') ||
      b.added_at.localeCompare(a.added_at),
  )[0]
  const count = due.data?.length
  return (
    <section aria-label="오늘 할 일" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="hp-title text-2xl font-bold">
          오늘은 <span className="hp-marker">한 섹션만</span> 읽어 볼까요?
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to="/report">
              <ClipboardList aria-hidden />
              공부 리포트
            </Link>
          </Button>
          {stats.data && (stats.data.streak > 0 || stats.data.sections_today > 0) && (
            <p className="flex items-center gap-1 rounded-md bg-brand px-2 py-1 text-sm font-bold text-brand-foreground">
              <Flame aria-hidden className="size-4" />
              {stats.data.streak}일 연속 · 오늘 {stats.data.sections_today}섹션
            </p>
          )}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className={`${TILE} hp-lift bg-card`}>
          <BookOpen aria-hidden />
          <div className="w-full min-w-0 flex-1">
            <p className="font-semibold">{recent.last_read_at ? '이어 읽기' : '읽기 시작'}</p>
            <p className="line-clamp-2 text-sm text-muted-foreground">{recent.title}</p>
          </div>
          <Button asChild>
            <Link to={`/papers/${recent.id}`}>읽기</Link>
          </Button>
        </div>
        {count !== undefined && (
          <div className={`${TILE} bg-card`}>
            <RotateCcw aria-hidden />
            <div className="flex-1">
              <p className="text-lg font-extrabold">
                {count > 0 ? `복습할 카드 ${count}장` : '오늘 복습은 끝'}
              </p>
              <p className="text-sm text-muted-foreground">
                {count > 0 ? '잊기 전에 다시 떠올려요.' : '‘몰라’를 누른 말이 여기 쌓여요.'}
              </p>
            </div>
            {count > 0 && (
              <Button asChild variant="outline">
                <Link to="/review">복습하기</Link>
              </Button>
            )}
          </div>
        )}
        <div className={`${TILE} bg-brand text-brand-foreground`}>
          <Gamepad2 aria-hidden />
          <div className="flex-1">
            <p className="font-semibold">1분 낱말 놀이</p>
            <p className="text-sm">짝 맞추기·받아쓰기·빈칸 채우기</p>
          </div>
          <Button asChild variant="outline">
            <Link to="/play">놀아 보기</Link>
          </Button>
        </div>
      </div>
    </section>
  )
}

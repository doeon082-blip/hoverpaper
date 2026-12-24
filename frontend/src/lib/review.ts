/** 복습 결과 남기기: 이 기기에 먼저 적고 동기화가 맥으로 보낸다(끊겨 있어도 된다). */

import { head } from '@/lib/text'
import { db } from '@/sync/db'
import { write, type Change } from '@/sync/outbox'

import type { Grade, ReviewKind, StudyCard } from './types'

export async function recordReview(
  term: string,
  kind: ReviewKind,
  grade: Grade,
  answer?: string,
  holdMs?: number,
): Promise<Change> {
  return write(
    'review_log',
    {
    term,
    kind,
    grade,
    answer: head(answer?.trim() ?? '', 5000) || null,
    reviewed_at: new Date().toISOString(),
    },
    { holdMs },
  )
}

/** 아직 맥에 안 간 복습이 있는 카드는 서버 목록에 남아 있어도 다시 내지 않는다. */
export async function withoutUnsent(cards: StudyCard[]): Promise<StudyCard[]> {
  const unsent = await db.outbox
    .filter((entry) => entry.table === 'review_log' && entry.row.grade !== 'again')
    .toArray()
  const done = new Set(unsent.map((e) => `${String(e.row.term)}|${String(e.row.kind)}`))
  return cards.filter((card) => !done.has(`${card.term}|${card.kind}`))
}

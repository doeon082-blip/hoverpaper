/** 리더의 공부 도우미: 읽기 준비도 · 다른 논문에서 본 낱말 · 섹션 끝 확인 질문. */

import { useState } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/api'
import { termKey } from '@/lib/highlight'
import { STATE_LABEL } from '@/lib/labels'
import { errorMessage } from '@/lib/messages'
import { recordReview } from '@/lib/review'
import type { KnowState, Readiness, RecallNote } from '@/lib/types'

export function ReadinessBox({ paperId }: { paperId: string }) {
  const [result, setResult] = useState<Readiness | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const check = async () => {
    setBusy(true)
    setMessage('핵심 개념을 고르는 중이에요…')
    try {
      setResult(await api.readiness(paperId))
      setMessage('')
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mb-3 space-y-1 text-sm">
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void check()}>
        읽기 준비도 {result ? '다시 ' : ''}보기
      </Button>
      {message && <p role="status">{message}</p>}
      {result && (
        <div className="space-y-1 rounded-lg border p-3">
          <p>준비도 {result.percent}% · 내가 '알아'로 표시한 핵심 개념의 비율</p>
          <Progress value={result.percent} aria-label={`읽기 준비도 ${result.percent}%`} />
          {result.first_concepts.length > 0 && (
            <p>먼저 볼 개념: {result.first_concepts.join(', ')}</p>
          )}
        </div>
      )}
    </div>
  )
}

export function RecallNotes({
  notes,
  states,
  cleared,
}: {
  notes: RecallNote[]
  states: ReadonlyMap<string, KnowState>
  cleared: ReadonlySet<string>
}) {
  // 해설을 받은 뒤에 바꾼 상태를 따른다. '알아'가 되면 더 알릴 것이 없다.
  const open = notes
    .map((note) => ({ ...note, state: states.get(termKey(note.term)) ?? note.state }))
    .filter((note) => note.state !== 'known' && !cleared.has(termKey(note.term)))
  if (open.length === 0) return null
  return (
    <ul aria-label="다른 논문에서 본 낱말" className="mb-3 space-y-1 rounded-lg border p-3 text-sm">
      {open.map((note) => (
        <li key={note.term}>
          <strong>{note.term}</strong> ({STATE_LABEL[note.state]}) · 전에{' '}
          <Link className="text-primary underline" to={`/papers/${note.paper_id}`}>
            {note.paper_title}
          </Link>
          에서도 나온 낱말이에요
        </li>
      ))}
    </ul>
  )
}

export function ComprehensionCheck({ id, question }: { id: string; question: string }) {
  const [answer, setAnswer] = useState('')
  const [done, setDone] = useState('')
  const [open, setOpen] = useState(false)
  const [sent, setSent] = useState(false)
  const grade = (right: boolean) => {
    setSent(true)
    void recordReview(id, 'question', right ? 'good' : 'again', answer).then(() =>
      setDone(right ? '기록했어요.' : '복습 카드에 담았어요. 곧 다시 물어볼게요.'),
    )
  }
  if (!open) {
    return (
      <Button size="sm" variant="outline" className="mt-6" onClick={() => setOpen(true)}>
        이해 확인 질문 풀기 (건너뛰어도 돼요)
      </Button>
    )
  }
  return (
    <section aria-label="이해 확인" className="mt-6 space-y-2 rounded-lg border p-3 text-sm">
      <h4 className="font-medium">이해 확인</h4>
      <p>{question}</p>
      {done ? (
        <p role="status">{done}</p>
      ) : (
        <>
          <Textarea
            aria-label="내 말로 답"
            placeholder="본문을 안 보고 내 말로 답해 보세요"
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
          />
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="outline" disabled={sent} onClick={() => grade(true)}>
              설명할 수 있었어
            </Button>
            <Button size="sm" variant="outline" disabled={sent} onClick={() => grade(false)}>
              막혔어
            </Button>
          </div>
        </>
      )}
    </section>
  )
}

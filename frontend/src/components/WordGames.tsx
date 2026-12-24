/** 놀이 두 가지: 듣고 철자 쓰기, 논문 문장 빈칸 채우기. 공부 기록은 바꾸지 않는다. */

import { Check, Volume2, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { bestScore, clozeQuestions, pickDictation, sameSpelling, saveScore } from '@/lib/game'
import { canSpeak, speak } from '@/lib/speak'
import { gloss } from '@/lib/text'
import type { VocabEntry } from '@/lib/types'

interface Props {
  vocab: VocabEntry[]
  onNext: () => void
}

function GameResult({
  game,
  score,
  total,
  onNext,
}: {
  game: string
  score: number
  total: number
  onNext: () => void
}) {
  return (
    <div className="hp-sheet space-y-3 rounded-lg border bg-card p-4 text-center">
      <p role="status" className="text-lg font-semibold">
        {total}개 중 {score}개 맞혔어요!
      </p>
      <p className="text-sm text-muted-foreground">
        최고 기록 {Math.max(score, bestScore(game))}개
      </p>
      <Button onClick={onNext}>한 판 더</Button>
    </div>
  )
}

export function Dictation({ vocab, onNext }: Props) {
  const [round] = useState(() => pickDictation(vocab))
  const [at, setAt] = useState(0)
  const [typed, setTyped] = useState('')
  const [right, setRight] = useState<boolean | null>(null)
  const [score, setScore] = useState(0)
  const [hint, setHint] = useState(false)
  const entry = round[at]
  if (round.length === 0) return <p>받아쓸 영어 낱말이 아직 없어요.</p>
  if (!entry) return <GameResult game="dictation" score={score} total={round.length} onNext={onNext} />

  const check = (event: FormEvent) => {
    event.preventDefault()
    if (right !== null || !typed.trim()) return
    const ok = sameSpelling(typed, entry.term)
    setRight(ok)
    if (ok) setScore(score + 1)
  }
  const next = () => {
    if (at + 1 === round.length) saveScore('dictation', score)
    setAt(at + 1)
    setTyped('')
    setRight(null)
    setHint(false)
    const following = round[at + 1]
    if (following) speak(following.term)
  }

  return (
    <section aria-label="받아쓰기" className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {at + 1} / {round.length} · 듣고 철자를 써 보세요.
      </p>
      {canSpeak() && (
        <Button variant="outline" onClick={() => speak(entry.term)}>
          <Volume2 aria-hidden />
          듣기
        </Button>
      )}
      <p>뜻: {gloss(entry.short_def)}</p>
      {hint && (
        <p className="text-sm">
          첫 글자 <b>{entry.term[0]}</b> · {entry.term.length}글자
        </p>
      )}
      <form onSubmit={check} className="flex gap-2">
        <Input
          aria-label="들은 낱말"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          lang="en"
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
        />
        <Button type="submit">확인</Button>
      </form>
      {right !== null && (
        <p role="status" className="flex items-center gap-1 font-medium">
          {right ? <Check aria-hidden /> : <X aria-hidden />}
          {right ? '맞았어요!' : `아쉬워요. 정답은 ${entry.term}`}
        </p>
      )}
      <div className="flex gap-2">
        {right === null && !hint && (
          <Button variant="ghost" onClick={() => setHint(true)}>
            첫 글자 보기
          </Button>
        )}
        <Button variant={right === null ? 'ghost' : 'default'} onClick={next}>
          {right === null ? '넘기기' : '다음'}
        </Button>
      </div>
    </section>
  )
}

export function Cloze({ vocab, onNext }: Props) {
  const [questions] = useState(() => clozeQuestions(vocab))
  const [at, setAt] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [score, setScore] = useState(0)
  const question = questions[at]
  if (questions.length === 0)
    return <p>빈칸 문제를 만들 논문 문장이 아직 모자라요. 섹션을 더 분석해 보세요.</p>
  if (!question)
    return <GameResult game="cloze" score={score} total={questions.length} onNext={onNext} />

  const pick = (choice: string) => {
    setPicked(choice)
    if (choice === question.term) setScore(score + 1)
  }
  const next = () => {
    if (at + 1 === questions.length) saveScore('cloze', score)
    setAt(at + 1)
    setPicked(null)
  }

  return (
    <section aria-label="빈칸 채우기" className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {at + 1} / {questions.length} · 논문 문장의 빈칸에 들어갈 말은?
      </p>
      <blockquote className="hp-sheet rounded-lg border bg-card p-4 font-serif text-lg leading-relaxed">
        {question.sentence}
      </blockquote>
      <ul aria-label="보기" className="grid grid-cols-2 gap-2">
        {question.choices.map((choice) => (
          <li key={choice}>
            <Button
              variant={picked !== null && choice === question.term ? 'default' : 'outline'}
              className="h-auto min-h-12 w-full py-2 whitespace-normal"
              disabled={picked !== null && choice !== question.term && choice !== picked}
              aria-pressed={picked === choice}
              onClick={() => picked === null && pick(choice)}
            >
              {picked !== null && choice === question.term && <Check aria-label="정답" />}
              {picked === choice && choice !== question.term && <X aria-label="틀림" />}
              {choice}
            </Button>
          </li>
        ))}
      </ul>
      {picked !== null && (
        <>
          <p role="status">
            {picked === question.term ? '맞았어요!' : '아쉬워요.'} {question.term}:{' '}
            {question.meaning}
          </p>
          <Button onClick={next}>다음</Button>
        </>
      )}
    </section>
  )
}

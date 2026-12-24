/** 복습: 요약 숫자 · 카드(답을 가리고 먼저 떠올리기) · 퀴즈 · 모은 학술 표현. */

import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'

import { SpeakButton } from '@/components/SpeakButton'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { useTermStates } from '@/hooks/useTermStates'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/messages'
import { canUsePhoneModel } from '@/lib/platform'
import { recordReview, withoutUnsent } from '@/lib/review'
import { useSettings } from '@/lib/settings'
import type { Grade, PhraseEntry, QuizItem, StudyCard, StudyStats, SyncRow } from '@/lib/types'
import { useLive } from '@/lib/useLive'
import { db } from '@/sync/db'
import { syncNow } from '@/sync/engine'
import { retract, UNDO_MS, write } from '@/sync/outbox'

/** 방금 남긴 기록이 맥에 간 뒤에 읽는다. 끊겨 있으면 syncNow가 바로 돌아온다. */
const afterSync =
  <T,>(load: () => Promise<T>) =>
  async () => {
    await syncNow()
    return load()
  }

const GRADES: [Grade, string][] = [
  ['again', '다시'],
  ['hard', '어려움'],
  ['good', '알맞음'],
]
const KIND_LABEL = { term: '전문 용어', english: '영어 단어', phrase: '학술 표현', question: '확인 질문' }

function percent(value: number | null): string {
  return value === null ? '기록 없음' : `${Math.round(value * 100)}%`
}

function Stats({ stats }: { stats: StudyStats }) {
  const rows: [string, string][] = [
    ['확인 질문 정답률(7일)', percent(stats.question_accuracy)],
    ['알아까지 걸린 날', stats.days_to_known === null ? '기록 없음' : `${stats.days_to_known}일`],
    ['복습 유지율', percent(stats.retention)],
  ]
  return (
    <section aria-label="이해도" className="space-y-1">
      {rows.every(([, value]) => value === '기록 없음') ? (
        <p className="rounded-lg border p-3 text-sm text-muted-foreground">
          복습을 몇 번 하면 정답률과 기억 유지율이 여기에 보여요.
        </p>
      ) : (
      <dl className="grid grid-cols-3 gap-2">
        {rows.map(([label, value]) => (
          <div key={label} className="rounded-lg border p-2">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-lg font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      )}
      <p className="text-sm text-muted-foreground">
        연속 {stats.streak}일 · 오늘 읽은 섹션 {stats.sections_today}개 ·{' '}
        <Link to="/report" className="underline">
          공부 리포트 보기
        </Link>
      </p>
    </section>
  )
}

function Retry({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div role="alert" className="space-y-2">
      <p>{errorMessage(error)}</p>
      <Button variant="outline" onClick={onRetry}>
        다시 시도
      </Button>
    </div>
  )
}

function Flashcard({
  card,
  onDone,
  onGrade,
}: {
  card: StudyCard
  onDone: () => void
  onGrade: (value: Grade, label: string, card: StudyCard, answer: string) => Promise<void>
}) {
  const [shown, setShown] = useState(false)
  const [answer, setAnswer] = useState('')
  const { setState } = useTermStates()
  // 저장이 끝나기 전에 또 누르면 기록이 두 번 남아 다음 복습일이 어긋난다.
  const [sent, setSent] = useState(false)
  const word = card.kind === 'term' || card.kind === 'english'
  const send = (save: () => Promise<unknown>) => {
    setSent(true)
    void save().then(onDone, () => setSent(false))
  }
  const grade = (value: Grade, label: string) => {
    setSent(true)
    void onGrade(value, label, card, answer).catch(() => setSent(false))
  }

  return (
    <Card className="space-y-3 p-4">
      <p className="text-xs text-muted-foreground">
        {KIND_LABEL[card.kind]}
        {card.paper_title && ` · ${card.paper_title}`}
      </p>
      <div className="flex items-start gap-1">
        <p className="font-serif text-xl">{card.front}</p>
        <SpeakButton text={card.front} label="문제 듣기" />
      </div>
      {card.kind === 'question' && (
        <Textarea
          aria-label="내 말로 답"
          placeholder="내 말로 답해 보면 더 오래 남아요 (안 써도 돼요)"
          value={answer}
          onChange={(event) => setAnswer(event.target.value)}
        />
      )}
      {!shown ? (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">뜻을 먼저 속으로 말해 본 뒤 눌러 보세요.</p>
          <Button className="w-full" onClick={() => setShown(true)}>
            떠올렸어 · 답 보기
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          <p>
            {card.back || '저장된 뜻이 없어요. 논문에서 확인해 보세요.'}
            <SpeakButton text={card.back} label="답 듣기" />
          </p>
          {card.detail && <p className="text-sm text-muted-foreground">{card.detail}</p>}
          {word && card.back && <Easier term={card.front} meaning={card.back} />}
          {card.wrong_answer && (
            <p className="text-sm">처음에는 이렇게 답했어요: “{card.wrong_answer}”</p>
          )}
          {card.paper_id && (
            <Link
              className="text-sm text-primary underline"
              to={`/papers/${card.paper_id}?section=${card.section_idx ?? 0}&q=${encodeURIComponent(card.kind === 'question' ? '' : card.front)}`}
            >
              논문에서 보기
            </Link>
          )}
          <p className="pt-2 text-sm font-medium">
            얼마나 기억났나요? 고른 정도에 따라 다음에 나올 날이 정해져요.
          </p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="얼마나 기억났나요">
            {GRADES.map(([value, label]) => (
              <Button
                key={value}
                variant="outline"
                disabled={sent}
                onClick={() => grade(value, label)}
              >
                {label}
              </Button>
            ))}
            {word && (
              <Button
                variant="ghost"
                disabled={sent}
                onClick={() =>
                  send(() => setState(card.term, card.kind as 'term' | 'english', 'known'))
                }
              >
                이제 알아 (복습에서 빼기)
              </Button>
            )}
          </div>
        </div>
      )}
    </Card>
  )
}

/** 폰 모델을 켠 안드로이드에서: 뜻이 어려우면 쉬운 말로 다시. */
function Easier({ term, meaning }: { term: string; meaning: string }) {
  const { phoneModel, phonePath } = useSettings()
  const [easy, setEasy] = useState<{ text: string; phone: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  if (!canUsePhoneModel() || !phoneModel || !phonePath) return null
  const explain = async () => {
    setBusy(true)
    try {
      const { explainEasier } = await import('@/lib/phone/define')
      setEasy(await explainEasier(term, meaning))
    } catch (error) {
      toast(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }
  return easy ? (
    <p className="rounded-md bg-muted p-2 text-sm" role="status">
      {easy.phone && <Badge variant="outline">폰 모델</Badge>} {easy.text}
    </p>
  ) : (
    <Button size="sm" variant="outline" disabled={busy} onClick={() => void explain()}>
      {busy ? '쉽게 바꾸는 중…' : '쉽게 다시 설명'}
    </Button>
  )
}

function Cards({ onReviewed }: { onReviewed: () => void }) {
  const due = useQuery({
    queryKey: ['due'],
    queryFn: afterSync(async () => withoutUnsent(await api.dueCards())),
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  })
  const [at, setAt] = useState(0)
  // 방금 고른 점수는 바로 적되 5초 동안은 맥에 안 보낸다. 그동안 되돌릴 수 있다.
  const grade = async (value: Grade, label: string, card: StudyCard, answer: string) => {
    const from = at
    const change = await recordReview(card.term, card.kind, value, answer, UNDO_MS)
    setAt(from + 1)
    // 보낼 때가 되면 보내고 요약 숫자를 다시 읽는다.
    window.setTimeout(() => void syncNow().then(onReviewed), UNDO_MS + 100)
    toast(`'${label}'(으)로 남겼어요`, {
      id: 'review',
      duration: UNDO_MS,
      action: {
        label: '되돌리기',
        onClick: () =>
          void retract(change).then((done) => {
            if (done) setAt(from) // 그 카드를 다시 낸다.
            else toast('이미 저장돼서 되돌릴 수 없어요.')
          }),
      },
    })
  }
  if (due.isError) return <Retry error={due.error} onRetry={() => void due.refetch()} />
  if (!due.data) return <p role="status">카드를 모으는 중…</p>
  const card = due.data[at]
  if (!card) {
    return (
      <p role="status">
        {at > 0 ? `${at}장 복습했어요. 오늘 몫은 끝!` : '지금 복습할 카드가 없어요. 읽다가 ‘헷갈려’를 누르면 여기에 모여요.'}
      </p>
    )
  }
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground" role="status">
        {at + 1} / {due.data.length}
      </p>
      <Flashcard
        key={`${card.kind}:${card.term}`}
        card={card}
        onGrade={grade}
        onDone={() => {
          setAt(at + 1)
          onReviewed()
        }}
      />
    </div>
  )
}

function Question({ item, onNext }: { item: QuizItem; onNext: () => void }) {
  const [picked, setPicked] = useState<number | null>(null)
  const { setState } = useTermStates()
  const choose = (index: number) => {
    setPicked(index)
    const right = index === item.answer
    const name = item.key || item.term.toLowerCase()
    void recordReview(name, item.kind, right ? 'good' : 'again')
    // 틀린 낱말은 '헷갈려'로 옮겨 곧 다시 나오게 한다.
    if (!right) void setState(name, item.kind, 'fuzzy', item.term)
  }
  return (
    <Card className="space-y-2 p-4">
      <p className="text-xs text-muted-foreground">{item.paper_title}</p>
      <div className="flex items-center gap-1">
        <p className="font-serif text-xl">{item.term}</p>
        <SpeakButton text={item.term} label={`'${item.term}' 발음 듣기`} />
      </div>
      <ul className="space-y-1">
        {item.choices.map((choice, index) => (
          <li key={choice}>
            <Button
              variant="outline"
              className="h-auto w-full justify-start py-2 text-left whitespace-normal"
              disabled={picked !== null}
              onClick={() => choose(index)}
            >
              {picked !== null && index === item.answer && '✓ 정답 · '}
              {picked === index && index !== item.answer && '✗ 고른 답 · '}
              {choice}
            </Button>
          </li>
        ))}
      </ul>
      {picked !== null && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="status">
            {picked === item.answer ? '맞았어요.' : '아쉬워요. 복습 카드에 담았어요.'}
          </p>
          <Button onClick={onNext}>다음 문제</Button>
        </div>
      )}
    </Card>
  )
}

function Quiz({ onReviewed }: { onReviewed: () => void }) {
  const quiz = useQuery({
    queryKey: ['quiz'],
    queryFn: afterSync(api.quiz),
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
  })
  const [at, setAt] = useState(0)
  if (quiz.isError) return <Retry error={quiz.error} onRetry={() => void quiz.refetch()} />
  if (!quiz.data) return <p role="status">문제를 만드는 중…</p>
  const item = quiz.data[at]
  if (!item) {
    return (
      <p role="status">
        {at > 0 ? '퀴즈를 다 풀었어요.' : '문제를 만들 용어가 아직 모자라요. 논문을 분석해 보세요.'}
      </p>
    )
  }
  return (
    <Question
      key={item.term}
      item={item}
      onNext={() => {
        setAt(at + 1)
        onReviewed()
      }}
    />
  )
}

function Phrases() {
  const phrases = useQuery({ queryKey: ['phrases'], queryFn: api.phrases, retry: false })
  // 지운 것은 맥에 보내기 전이라도 바로 감춘다.
  const local = useLive(
    async () => (await db.rows.where('table').equals('phrases').toArray()).map((r) => r.row),
    [],
    [] as SyncRow[],
  )
  const gone = new Set(local.filter((r) => r.deleted_at).map((r) => r.id))
  const remove = async ({ id, phrase, meaning, example, paper_id }: PhraseEntry) => {
    const row = { id, phrase, meaning, example, ...(paper_id && { paper_id }) }
    await write('phrases', row, { deleted: true })
    toast(`'${phrase}' 표현을 지웠어요`, {
      duration: 5000,
      action: { label: '되돌리기', onClick: () => void write('phrases', row) },
    })
  }
  if (phrases.isError) return <Retry error={phrases.error} onRetry={() => void phrases.refetch()} />
  if (!phrases.data) return <p role="status">불러오는 중…</p>
  const shown = phrases.data.filter((entry) => !gone.has(entry.id))
  if (shown.length === 0) return <p>섹션을 분석하면 논문에 자주 쓰는 표현이 모여요.</p>
  return (
    <ul className="space-y-2">
      {shown.map((entry) => (
        <li key={entry.id} className="rounded-lg border p-3">
          <p className="font-medium">
            {entry.phrase}
            <SpeakButton text={entry.phrase} label={`'${entry.phrase}' 듣기`} />
          </p>
          <p className="text-sm">{entry.meaning}</p>
          {entry.example && (
            <p className="text-sm text-muted-foreground">
              {entry.example}
              <SpeakButton text={entry.example} label="예문 듣기" />
            </p>
          )}
          {entry.paper_id && (
            <Link className="text-sm text-primary underline" to={`/papers/${entry.paper_id}`}>
              {entry.paper_title}
            </Link>
          )}
          <Button
            variant="ghost"
            size="sm"
            className="float-right text-muted-foreground"
            aria-label={`'${entry.phrase}' 지우기`}
            onClick={() => void remove(entry)}
          >
            지우기
          </Button>
        </li>
      ))}
    </ul>
  )
}

export default function ReviewPage() {
  const stats = useQuery({
    queryKey: ['study-stats'],
    queryFn: afterSync(api.studyStats),
    retry: false,
  })
  const refresh = () => void stats.refetch()
  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4">
      <h2 className="hp-title text-2xl font-bold">
        <span className="hp-marker">복습</span>
      </h2>
      {stats.data && <Stats stats={stats.data} />}
      <Tabs defaultValue="cards">
        <TabsList>
          <TabsTrigger value="cards">복습 카드</TabsTrigger>
          <TabsTrigger value="quiz">퀴즈</TabsTrigger>
          <TabsTrigger value="phrases">학술 표현</TabsTrigger>
        </TabsList>
        <TabsContent value="cards">
          <Cards onReviewed={refresh} />
        </TabsContent>
        <TabsContent value="quiz">
          <Quiz onReviewed={refresh} />
        </TabsContent>
        <TabsContent value="phrases">
          <Phrases />
        </TabsContent>
      </Tabs>
    </main>
  )
}

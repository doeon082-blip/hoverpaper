/** 놀이: 짝 맞추기·받아쓰기·빈칸 채우기, 그리고 귀로 듣기. 공부 기록은 바꾸지 않아 편하게 눌러 볼 수 있다. */

import { useQuery } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'

import { SpeakButton } from '@/components/SpeakButton'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Cloze, Dictation } from '@/components/WordGames'
import { api } from '@/lib/api'
import { pickRound, shuffle } from '@/lib/game'
import { errorMessage } from '@/lib/messages'
import { useSettings } from '@/lib/settings'
import { speak } from '@/lib/speak'
import { gloss } from '@/lib/text'
import type { VocabEntry } from '@/lib/types'

function Match({ round, onNext }: { round: VocabEntry[]; onNext: () => void }) {
  const [meanings] = useState(() => shuffle(round))
  const [word, setWord] = useState<string | null>(null)
  const [done, setDone] = useState<ReadonlySet<string>>(new Set())
  const [tries, setTries] = useState(0)
  const [message, setMessage] = useState('왼쪽 낱말을 누르고, 맞는 뜻을 눌러요.')

  const answer = (entry: VocabEntry) => {
    if (!word) return setMessage('먼저 왼쪽에서 낱말을 골라요.')
    setTries(tries + 1)
    if (entry.term === word) {
      setDone(new Set(done).add(entry.term))
      setMessage(`맞았어요: ${entry.term}`)
      setWord(null)
    } else {
      setMessage('아니에요. 다른 뜻을 골라 볼까요?')
    }
  }

  const tile = 'h-auto min-h-14 w-full justify-start py-2 text-left whitespace-normal'
  return (
    <section aria-label="짝 맞추기" className="space-y-3">
      <p role="status">
        {done.size === round.length
          ? `${round.length}쌍을 모두 맞혔어요! (누른 횟수 ${tries}번)`
          : message}
      </p>
      <div className="grid grid-cols-[2fr_3fr] gap-2">
        <ul aria-label="낱말" className="space-y-2">
          {round.map((entry) => (
            <li key={entry.term}>
              <Button
                variant={word === entry.term ? 'default' : 'outline'}
                aria-pressed={word === entry.term}
                disabled={done.has(entry.term)}
                className={`${tile} hp-title text-base`}
                onClick={() => {
                  setWord(entry.term)
                  speak(entry.term)
                }}
              >
                {done.has(entry.term) && <Check aria-label="맞힘" />}
                {entry.term}
              </Button>
            </li>
          ))}
        </ul>
        <ul aria-label="뜻" className="space-y-2">
          {meanings.map((entry) => (
            <li key={entry.term}>
              <Button
                variant="outline"
                disabled={done.has(entry.term)}
                className={tile}
                onClick={() => answer(entry)}
              >
                {done.has(entry.term) && <Check aria-label="맞힘" />}
                {gloss(entry.short_def)}
              </Button>
            </li>
          ))}
        </ul>
      </div>
      <Button variant={done.size === round.length ? 'default' : 'ghost'} onClick={onNext}>
        {done.size === round.length ? '한 판 더' : '다른 낱말로'}
      </Button>
    </section>
  )
}

export default function PlayPage() {
  const vocab = useQuery({ queryKey: ['vocab'], queryFn: api.vocab, retry: false })
  const { pairs } = useSettings()
  const [turn, setTurn] = useState(0)
  const [picked, setPicked] = useState<{ turn: number; round: VocabEntry[] } | null>(null)
  // 새 판을 누를 때만 다시 섞는다(화면이 새로 그려져도 그대로).
  if (vocab.data && picked?.turn !== turn) setPicked({ turn, round: pickRound(vocab.data, Math.random, pairs) })
  const round = picked?.round ?? []
  const script = (vocab.data ?? [])
    .filter((v) => v.short_def)
    .map((v) => `${v.term}.\n${v.short_def}.`)
    .join('\n')

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <h2 className="hp-title text-2xl font-bold">
        <span className="hp-marker">낱말 놀이</span>
      </h2>
      {vocab.isPending && <p role="status">낱말을 모으는 중…</p>}
      {vocab.isError && <p role="alert">{errorMessage(vocab.error)}</p>}
      {vocab.data && round.length < 2 && (
        <div className="space-y-2">
          <p>놀려면 낱말이 2개 이상 필요해요. 논문에서 섹션을 분석해 보세요.</p>
          <Button asChild>
            <Link to="/">논문 보러 가기</Link>
          </Button>
        </div>
      )}
      {vocab.data && round.length >= 2 && (
        <Tabs defaultValue="match" className="gap-3">
          <TabsList>
            <TabsTrigger value="match">짝 맞추기</TabsTrigger>
            <TabsTrigger value="dictation">받아쓰기</TabsTrigger>
            <TabsTrigger value="cloze">빈칸 채우기</TabsTrigger>
          </TabsList>
          <TabsContent value="match">
            <Match key={turn} round={round} onNext={() => setTurn(turn + 1)} />
          </TabsContent>
          <TabsContent value="dictation">
            <Dictation key={turn} vocab={vocab.data} onNext={() => setTurn(turn + 1)} />
          </TabsContent>
          <TabsContent value="cloze">
            <Cloze key={turn} vocab={vocab.data} onNext={() => setTurn(turn + 1)} />
          </TabsContent>
        </Tabs>
      )}
      {script && (
        <section className="hp-sheet space-y-1 rounded-lg border bg-card p-4">
          <h3 className="font-semibold">귀로 듣기</h3>
          <p className="text-sm text-muted-foreground">
            단어장의 낱말과 뜻을 처음부터 읽어 줘요. 산책하면서 들어 보세요.
          </p>
          <SpeakButton text={script} label="낱말 전부 듣기" caption="전부 듣기" />
        </section>
      )}
    </main>
  )
}

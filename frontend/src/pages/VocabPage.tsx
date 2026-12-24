/** 단어장: 전문 용어 / 영어 단어, 상태 필터, 노션용 마크다운 복사. */

import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { flushSync } from 'react-dom'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'

import { SpeakButton } from '@/components/SpeakButton'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useTermStates } from '@/hooks/useTermStates'
import { api } from '@/lib/api'
import { copyText } from '@/lib/clipboard'
import { termKey } from '@/lib/highlight'
import { STATE_LABEL } from '@/lib/labels'
import { errorMessage } from '@/lib/messages'
import { canPrint } from '@/lib/platform'
import { speak } from '@/lib/speak'
import type { KnowState, TermKind, VocabEntry } from '@/lib/types'

type Filter = 'all' | 'fuzzy' | 'unknown'
const FILTERS: [Filter, string][] = [
  ['all', '전체'],
  ['unknown', '몰라'],
  ['fuzzy', '헷갈려'],
]

function Line({ title, text, listen }: { title: string; text: string; listen: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{title}</dt>
      <dd className="flex items-start gap-1">
        <span className="min-w-0 flex-1">{text}</span>
        <SpeakButton text={text} label={listen} />
      </dd>
    </div>
  )
}

/** 낱말을 누르면 소리 내어 읽고, 뜻·예문·논문 속 문장을 편다. */
function VocabRow({
  entry,
  state,
  onState,
}: {
  entry: VocabEntry
  state: KnowState | null
  onState: (state: KnowState) => void
}) {
  const [open, setOpen] = useState(false)
  const details =
    entry.short_def || entry.in_paper || entry.analogy || entry.example || entry.evidence
  return (
    <li className="hp-sheet space-y-1 rounded-lg border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="min-h-11 rounded-md text-left font-medium underline decoration-dotted underline-offset-4"
          aria-expanded={open}
          onClick={() => {
            if (!open) speak(entry.term)
            setOpen(!open)
          }}
        >
          {entry.term}
        </button>
        <SpeakButton text={entry.term} label={`'${entry.term}' 발음 듣기`} />
        {entry.pronunciation && (
          <span className="text-sm text-muted-foreground">[{entry.pronunciation}]</span>
        )}
        {state && <Badge variant="secondary">{STATE_LABEL[state]}</Badge>}
        {entry.paper_count > 0 && (
          <span className="text-sm text-muted-foreground" title={entry.paper_titles.join('\n')}>
            논문 {entry.paper_count}편
          </span>
        )}
      </div>
      <p className="text-sm text-muted-foreground">{entry.short_def || '설명이 아직 없어요.'}</p>
      {open && (
        <dl className="space-y-2 rounded-lg bg-muted/50 p-3 text-sm">
          {entry.short_def && <Line title="뜻" text={entry.short_def} listen="뜻 듣기" />}
          {entry.in_paper && <Line title="이 논문에서" text={entry.in_paper} listen="쓰임 듣기" />}
          {entry.analogy && <Line title="비유" text={entry.analogy} listen="비유 듣기" />}
          {entry.example && <Line title="예문" text={entry.example} listen="예문 듣기" />}
          {entry.evidence && (
            <Line title="논문 속 문장" text={entry.evidence} listen="논문 속 문장 듣기" />
          )}
          {!details && (
            <p>이 낱말이 나온 섹션을 ‘이 섹션 분석’하면 뜻과 예문이 생겨요.</p>
          )}
        </dl>
      )}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`${entry.term} 얼마나 아나요`}>
        {(['known', 'fuzzy', 'unknown'] as const).map((value) => (
          <Button
            key={value}
            size="sm"
            variant={state === value ? 'default' : 'outline'}
            aria-pressed={state === value}
            onClick={() => onState(value)}
          >
            {STATE_LABEL[value]}
          </Button>
        ))}
      </div>
    </li>
  )
}

export default function VocabPage() {
  const [kind, setKind] = useState<TermKind>('term')
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [hidden, setHidden] = useState(false)
  const { states, cleared, setState, clearState } = useTermStates()
  const vocab = useQuery({ queryKey: ['vocab'], queryFn: api.vocab, retry: false })

  const nameOf = (entry: VocabEntry) => entry.key || termKey(entry.term)
  const stateOf = (entry: VocabEntry) =>
    states.get(nameOf(entry)) ?? (cleared.has(nameOf(entry)) ? null : entry.state)
  const ofKind = (vocab.data ?? []).filter((entry) => entry.kind === kind)
  const needle = query.trim().toLowerCase()
  const rows = ofKind.filter(
    (entry) =>
      (filter === 'all' || stateOf(entry) === filter) &&
      `${entry.term} ${entry.short_def}`.toLowerCase().includes(needle),
  )

  const copyMarkdown = async () => {
    try {
      const text = await (await api.exportFile('md')).text()
      if (!(await copyText(text))) throw new Error('복사 실패')
      toast('마크다운을 복사했어요. 노션에 붙여 넣으세요.')
    } catch (error) {
      toast(errorMessage(error))
    }
  }

  // 화면에 보이는 낱말만 찍는다. 뜻을 비우면 손으로 푸는 시험지가 된다.
  const print = (hide: boolean) => {
    flushSync(() => setHidden(hide))
    window.print()
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <div className="hp-screen space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="hp-title text-2xl font-bold">
          <span className="hp-marker">단어장</span>
        </h2>
        <div className="flex flex-wrap gap-1.5">
          {canPrint() && (
            <>
              <Button variant="outline" size="sm" onClick={() => print(false)}>
                인쇄·PDF
              </Button>
              <Button variant="outline" size="sm" onClick={() => print(true)}>
                뜻 가리고 인쇄
              </Button>
            </>
          )}
          <Button variant="outline" size="sm" onClick={() => void copyMarkdown()}>
            노션용 마크다운 복사
          </Button>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        낱말을 누르면 소리 내어 읽고 뜻과 예문을 보여 줘요. 눌린 상태를 다시 누르면 표시가 풀려요.
      </p>
      <Input
        aria-label="낱말 찾기"
        placeholder="영어나 뜻으로 찾기"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <Tabs value={kind} onValueChange={(value) => setKind(value as TermKind)}>
        <TabsList>
          <TabsTrigger value="term">전문 용어</TabsTrigger>
          <TabsTrigger value="english">영어 단어</TabsTrigger>
        </TabsList>
        <TabsContent value={kind} className="space-y-4">
      <div className="flex gap-1.5" role="group" aria-label="상태 필터">
        {FILTERS.map(([value, label]) => (
          <Button
            key={value}
            size="sm"
            variant={filter === value ? 'default' : 'outline'}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {label}
            <span aria-hidden="true">
              {ofKind.filter((e) => value === 'all' || stateOf(e) === value).length}
            </span>
          </Button>
        ))}
      </div>
      {vocab.isError && (
        <div role="alert" className="space-y-2">
          <p>{errorMessage(vocab.error)}</p>
          <Button variant="outline" onClick={() => void vocab.refetch()}>
            다시 시도
          </Button>
        </div>
      )}
      {vocab.data && rows.length === 0 && needle !== '' && (
        <p role="status">‘{query}’에 맞는 낱말이 없어요.</p>
      )}
      {vocab.data && rows.length === 0 && needle === '' && (
        <div className="space-y-2">
          <p>여기에 담긴 말이 없어요. 논문에서 섹션을 분석하고 표시해 보세요.</p>
          <Button asChild>
            <Link to="/">논문 보러 가기</Link>
          </Button>
        </div>
      )}
      <ul className="space-y-2">
        {rows.map((entry) => (
          <VocabRow
            key={`${entry.term}-${entry.kind}`}
            entry={entry}
            state={stateOf(entry)}
            onState={(value) => {
              const change = stateOf(entry) === value ? clearState : setState
              void change(nameOf(entry), entry.kind, value, entry.term)
            }}
          />
        ))}
      </ul>
        </TabsContent>
      </Tabs>
      </div>
      <div className="hp-print">
        <h2 className="hp-title mb-2 text-xl font-bold">
          HoverPaper {kind === 'term' ? '전문 용어' : '영어 단어'} {rows.length}개
        </h2>
        <table>
          <thead>
            <tr>
              <th>낱말</th>
              <th>{hidden ? '뜻 (적어 보기)' : '뜻'}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((entry) => (
              <tr key={`${entry.term}-${entry.kind}`}>
                <td>{entry.term}</td>
                <td className={hidden ? 'w-2/3' : undefined}>{hidden ? '' : entry.short_def}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  )
}

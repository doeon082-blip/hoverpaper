/** 단어장: 전문 용어 / 영어 단어, 상태 필터, 노션용 마크다운 복사. */

import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useTermStates } from '@/hooks/useTermStates'
import { api } from '@/lib/api'
import { copyText } from '@/lib/clipboard'
import { termKey } from '@/lib/highlight'
import { STATE_LABEL } from '@/lib/labels'
import { errorMessage } from '@/lib/messages'
import type { TermKind } from '@/lib/types'

type Filter = 'all' | 'fuzzy' | 'unknown'
const FILTERS: [Filter, string][] = [
  ['fuzzy', '헷갈려'],
  ['unknown', '몰라'],
  ['all', '전체'],
]

export default function VocabPage() {
  const [kind, setKind] = useState<TermKind>('term')
  const [filter, setFilter] = useState<Filter>('all')
  const { states, setState } = useTermStates()
  const vocab = useQuery({ queryKey: ['vocab'], queryFn: api.vocab, retry: false })

  const rows = (vocab.data ?? []).filter((entry) => {
    const state = states.get(termKey(entry.term)) ?? entry.state
    return entry.kind === kind && (filter === 'all' || state === filter)
  })

  const copyMarkdown = async () => {
    try {
      const text = await (await api.exportFile('md')).text()
      if (!(await copyText(text))) throw new Error('복사 실패')
      toast('마크다운을 복사했어요. 노션에 붙여 넣으세요.')
    } catch (error) {
      toast(errorMessage(error))
    }
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">단어장</h2>
        <Button variant="outline" onClick={() => void copyMarkdown()}>
          노션용 마크다운 복사
        </Button>
      </div>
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
      {vocab.data && rows.length === 0 && (
        <div className="space-y-2">
          <p>여기에 담긴 말이 없어요. 논문에서 섹션을 분석하고 표시해 보세요.</p>
          <Button asChild>
            <Link to="/">논문 보러 가기</Link>
          </Button>
        </div>
      )}
      <ul className="divide-y">
        {rows.map((entry) => {
          const state = states.get(termKey(entry.term)) ?? entry.state
          return (
            <li key={`${entry.term}-${entry.kind}`} className="space-y-1 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{entry.term}</span>
                {state && <Badge variant="secondary">{STATE_LABEL[state]}</Badge>}
                {entry.paper_count > 0 && (
                  <span
                    className="text-sm text-muted-foreground"
                    title={entry.paper_titles.join('\n')}
                  >
                    논문 {entry.paper_count}편
                  </span>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                {entry.short_def || '설명이 아직 없어요.'}
              </p>
              <div className="flex gap-1.5">
                {(['known', 'fuzzy', 'unknown'] as const).map((value) => (
                  <Button
                    key={value}
                    size="sm"
                    variant={state === value ? 'default' : 'ghost'}
                    aria-pressed={state === value}
                    onClick={() => void setState(entry.term, entry.kind, value)}
                  >
                    {STATE_LABEL[value]}
                  </Button>
                ))}
              </div>
            </li>
          )
        })}
      </ul>
        </TabsContent>
      </Tabs>
    </main>
  )
}

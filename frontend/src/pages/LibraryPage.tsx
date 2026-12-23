/** 홈: 논문 카드 목록. 비어 있으면 샘플 논문과 PDF 올리기 버튼. */

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { PaperCard } from '@/components/PaperCard'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { api, ApiError } from '@/lib/api'
import { SAMPLES } from '@/lib/arxiv'
import { errorMessage } from '@/lib/messages'
import type { PaperSummary } from '@/lib/types'

const AddPaperDialog = lazy(() => import('@/components/AddPaperDialog'))

/** 맥이 꺼져 있으면 마지막으로 받은 목록을 보여 준다. */
async function loadLibrary(): Promise<PaperSummary[]> {
  try {
    const list = await api.listPapers()
    void import('@/sync/db').then((m) => m.cacheList(list))
    return list
  } catch (error) {
    if (error instanceof ApiError && error.code === 'OFFLINE') {
      const cached = await (await import('@/sync/db')).cachedList()
      if (cached) return cached
    }
    throw error
  }
}

export default function LibraryPage() {
  const navigate = useNavigate()
  const client = useQueryClient()
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const papers = useQuery({ queryKey: ['papers'], queryFn: loadLibrary, retry: false })

  const opened = (id: string) => {
    void client.invalidateQueries({ queryKey: ['papers'] })
    navigate(`/papers/${id}`)
  }

  const addSample = async (name: string, id: string) => {
    setBusy(`${name} 논문을 가져오는 중…`)
    setFailure(null)
    try {
      opened((await api.addArxiv(`https://arxiv.org/abs/${id}`)).id)
    } catch (error) {
      setFailure(errorMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const needle = query.trim().toLowerCase()
  const shown = (papers.data ?? []).filter((p) =>
    `${p.title} ${p.authors.join(' ')}`.toLowerCase().includes(needle),
  )

  return (
    <main className="mx-auto max-w-5xl space-y-4 p-4">
      <div className="flex gap-2">
        <Input
          aria-label="내 논문 검색"
          placeholder="제목이나 저자로 찾기"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button onClick={() => setAdding(true)}>논문 추가</Button>
      </div>
      {papers.isPending && (
        <div className="grid gap-3 md:grid-cols-2" role="status" aria-label="불러오는 중">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      )}
      {papers.isError && (
        <div role="alert" className="space-y-2">
          <p>{errorMessage(papers.error)}</p>
          <Button variant="outline" onClick={() => void papers.refetch()}>
            다시 시도
          </Button>
        </div>
      )}
      {papers.data?.length === 0 && (
        <section className="space-y-3 rounded-xl border p-6 text-center">
          <p className="font-medium">아직 논문이 없어요. 샘플로 바로 시작해 보세요.</p>
          <div className="flex flex-wrap justify-center gap-2">
            {SAMPLES.map((sample) => (
              <Button
                key={sample.id}
                disabled={Boolean(busy)}
                onClick={() => void addSample(sample.name, sample.id)}
              >
                샘플: {sample.name}
              </Button>
            ))}
            <Button variant="outline" onClick={() => setAdding(true)}>
              PDF 올리기
            </Button>
          </div>
        </section>
      )}
      {busy && <p role="status">{busy}</p>}
      {failure && (
        <p role="alert" className="text-destructive">
          {failure}
        </p>
      )}
      {papers.data && papers.data.length > 0 && shown.length === 0 && (
        <div className="space-y-2">
          <p>'{query}'에 맞는 논문이 없어요.</p>
          <Button variant="outline" onClick={() => setQuery('')}>
            검색어 지우기
          </Button>
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {shown.map((paper) => (
          <PaperCard key={paper.id} paper={paper} />
        ))}
      </div>
      {adding && (
        <Suspense fallback={null}>
          <AddPaperDialog open onOpenChange={setAdding} onAdded={(paper) => opened(paper.id)} />
        </Suspense>
      )}
    </main>
  )
}

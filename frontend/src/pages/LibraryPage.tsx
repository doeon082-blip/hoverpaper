/** 홈: 논문 카드 목록. 비어 있으면 샘플 논문과 PDF 올리기 버튼. */

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { PaperCard } from '@/components/PaperCard'
import { SearchBox } from '@/components/SearchBox'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { api, ApiError } from '@/lib/api'
import { SAMPLES } from '@/lib/arxiv'
import { isLocalId } from '@/lib/id'
import { DEMO } from '@/lib/platform'
import { errorMessage } from '@/lib/messages'
import type { PaperSummary } from '@/lib/types'

const AddPaperDialog = lazy(() => import('@/components/AddPaperDialog'))
const TodayPanel = lazy(() => import('@/components/TodayPanel'))

/** 맥이 꺼져 있으면 마지막으로 받은 목록을 보여 준다. 아직 못 올린 PDF는 항상 맨 앞에. */
async function loadLibrary(): Promise<PaperSummary[]> {
  try {
    const list = await api.listPapers()
    const store = await import('@/sync/db')
    void store.cacheList(list)
    return [...(await store.localSummaries()), ...list]
  } catch (error) {
    if (error instanceof ApiError && error.code === 'OFFLINE') {
      const store = await import('@/sync/db')
      const local = await store.localSummaries()
      const cached = await store.cachedList()
      if (cached || local.length > 0) return [...local, ...(cached ?? [])]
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
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set())
  const papers = useQuery({ queryKey: ['papers'], queryFn: loadLibrary, retry: false })

  /** 5초 동안 되돌릴 수 있게, 서버에는 시간이 지난 뒤에 알린다. */
  const remove = async (paper: PaperSummary) => {
    setLeaving((ids) => new Set(ids).add(paper.id))
    // 알림 라이브러리는 첫 화면에 싣지 않고 쓸 때 받는다.
    const { toast } = await import('sonner')
    const restore = () => setLeaving((ids) => new Set([...ids].filter((id) => id !== paper.id)))
    const commit = async () => {
      try {
        // 못 올린 PDF는 이 기기에만 있어 서버에 알릴 것이 없다.
        if (!isLocalId(paper.id)) await api.removePaper(paper.id)
        await (await import('@/sync/db')).forgetPaper(paper.id)
        client.removeQueries({ queryKey: ['paper', paper.id] })
        await client.invalidateQueries({ queryKey: ['papers'] })
      } catch (error) {
        toast(errorMessage(error))
      }
      restore()
    }
    const notice = toast(`'${paper.title}' 논문을 목록에서 뺐어요`, {
      duration: Infinity,
      description: '표시와 기록은 남아요. 같은 논문을 다시 추가하면 돌아와요.',
      action: {
        label: '되돌리기',
        onClick: () => {
          clearTimeout(timer)
          restore()
        },
      },
    })
    const timer = setTimeout(() => {
      toast.dismiss(notice)
      void commit()
    }, 5000)
  }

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
  const listed = (papers.data ?? []).filter((p) => !leaving.has(p.id))
  const shown = listed.filter((p) =>
    `${p.title} ${p.authors.join(' ')}`.toLowerCase().includes(needle),
  )

  return (
    <main className="mx-auto max-w-5xl space-y-4 p-4">
      {listed.length > 0 && (
        <Suspense fallback={null}>
          <TodayPanel papers={listed} />
        </Suspense>
      )}
      <div className="flex gap-2">
        <Input
          aria-label="내 논문 검색"
          placeholder="제목이나 저자로 찾기"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {!DEMO && <Button onClick={() => setAdding(true)}>논문 추가</Button>}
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
      {papers.data && listed.length === 0 && (
        <section className="space-y-3 rounded-xl border p-6 text-center">
          <p className="font-medium">아직 논문이 없어요. 샘플로 바로 시작해 보세요.</p>
          <ol className="mx-auto max-w-md list-inside list-decimal text-left text-sm text-muted-foreground">
            <li>논문을 넣어요 (arXiv 주소나 PDF)</li>
            <li>섹션을 분석하면 어려운 말에 밑줄과 뜻이 달려요</li>
            <li>모르는 말은 ‘복습’에서 다시 만나요</li>
          </ol>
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
      {listed.length > 0 && shown.length === 0 && (
        <div className="space-y-2">
          <p>'{query}'에 맞는 논문이 없어요.</p>
          <Button variant="outline" onClick={() => setQuery('')}>
            검색어 지우기
          </Button>
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {shown.map((paper) => (
          <PaperCard key={paper.id} paper={paper} onRemove={(p) => void remove(p)} />
        ))}
      </div>
      {listed.length > 0 && <SearchBox />}
      {adding && (
        <Suspense fallback={null}>
          <AddPaperDialog open onOpenChange={setAdding} onAdded={(paper) => opened(paper.id)} />
        </Suspense>
      )}
    </main>
  )
}

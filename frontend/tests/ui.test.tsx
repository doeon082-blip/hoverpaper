import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Toaster } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import AddPaperDialog from '@/components/library/AddPaperDialog'
import { SyncBadge } from '@/components/SyncBadge'
import TodayPanel from '@/components/library/TodayPanel'
import { shortcutFor } from '@/hooks/useShortcuts'
import { ApiError } from '@/lib/apiError'
import { looksLikeArxiv } from '@/lib/arxiv'
import { errorMessage, MESSAGES } from '@/lib/messages'
import { findTextRange } from '@/lib/reader/textRange'
import LibraryPage from '@/pages/LibraryPage'
import { termsFromWords } from '@/pdf/words'
import { setStatus, syncLabel, type SyncStatus } from '@/sync/status'

import { fakeServer, resetLocal, term } from './fakeServer'

beforeEach(resetLocal)

it('오류 문구는 한국어 한 줄이고 어떻게 하면 되는지 말한다', () => {
  for (const [code, message] of Object.entries(MESSAGES)) {
    expect(message, code).toMatch(/[가-힣]/)
    expect(message, code).not.toContain('\n')
    expect(message, code).toMatch(/주세요|해 주세요|있어요|지원/)
  }
  expect(errorMessage(new ApiError(503, 'LLM_UNAVAILABLE', ''))).toBe(MESSAGES.LLM_UNAVAILABLE)
  expect(errorMessage(new Error('boom'))).toBe(MESSAGES.UNKNOWN)
})

it('동기화 표시: 보낼 것 개수와 마지막 시각', () => {
  const base: SyncStatus = { state: 'synced', lastSyncAt: null, pendingChanges: 0, pendingAnalyses: 0 }
  expect(syncLabel(base)).toBe('동기화됨')
  expect(syncLabel({ ...base, pendingChanges: 3 })).toBe('보낼 것 3개')
  expect(syncLabel({ ...base, state: 'offline', pendingAnalyses: 2 })).toBe(
    '맥 연결 안 됨 · 분석 대기 2개',
  )
  setStatus({
    ...base,
    pendingChanges: 3,
    pendingByTable: { user_term_states: 2, reading_position: 1 },
    lastSyncAt: '2026-01-01T00:00:00Z',
  })
  render(<SyncBadge />)
  fireEvent.click(screen.getByRole('button', { name: '보낼 것 3개' }))
  expect(screen.getByText('보낼 변경: 3개')).toBeInTheDocument()
  expect(screen.getByText('이해 상태 2개, 읽던 위치 1개')).toBeInTheDocument()
  expect(screen.getByText(/마지막 동기화:/).textContent).not.toContain('아직 없음')
})

describe('라이브러리', () => {
  const open = () =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <LibraryPage />
        </MemoryRouter>
      </QueryClientProvider>,
    )

  it('비어 있으면 샘플 3개와 PDF 올리기 버튼', async () => {
    fakeServer({ 'GET /papers': () => [] })
    open()
    for (const name of ['샘플: LoRA', '샘플: Attention', '샘플: RAG', 'PDF 올리기']) {
      expect(await screen.findByRole('button', { name })).toBeInTheDocument()
    }
  })

  it('맥에 연결할 수 없으면 이유와 다시 시도', async () => {
    fakeServer().offline = true
    open()
    expect(await screen.findByText(MESSAGES.OFFLINE)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument()
  })
})

it('arXiv 형식이 틀리면 바로 알리고 서버를 부르지 않는다', () => {
  const server = fakeServer()
  render(<AddPaperDialog open onOpenChange={() => {}} onAdded={() => {}} />)
  fireEvent.change(screen.getByLabelText('arXiv 주소'), { target: { value: 'https://example.com' } })
  fireEvent.click(screen.getByRole('button', { name: '가져오기' }))
  expect(screen.getByRole('alert')).toHaveTextContent(MESSAGES.BAD_URL)
  expect(server.calls).toHaveLength(0)
})

it('arXiv 형식 판정', () => {
  for (const ok of ['2106.09685', 'arXiv:2106.09685v2', 'https://arxiv.org/abs/2106.09685', 'huggingface.co/papers/2106.09685']) {
    expect(looksLikeArxiv(ok), ok).toBe(true)
  }
  for (const bad of ['', 'hello', 'https://example.com/abs/2106.09685', 'arxiv.org/abs/none']) {
    expect(looksLikeArxiv(bad), bad).toBe(false)
  }
})

it('단축키: 한글 자판에서도 같은 키, 입력창에서는 무시', () => {
  const press = (init: KeyboardEventInit, target: Element = document.body) => {
    let name: ReturnType<typeof shortcutFor> = null
    const listener = (event: Event) => (name = shortcutFor(event as KeyboardEvent))
    target.addEventListener('keydown', listener)
    fireEvent.keyDown(target, init)
    target.removeEventListener('keydown', listener)
    return name
  }
  expect(press({ key: 'ㅓ', code: 'KeyJ' })).toBe('next')
  expect(press({ key: 'z', code: 'KeyZ', ctrlKey: true })).toBe('undo')
  expect(press({ key: 'z', code: 'KeyZ', metaKey: true, shiftKey: true })).toBe('redo')
  expect(press({ key: 'c', code: 'KeyC', metaKey: true })).toBeNull()
  const input = document.body.appendChild(document.createElement('input'))
  expect(press({ key: 'j', code: 'KeyJ' }, input)).toBeNull()
  input.remove()
})

it('여러 노드에 걸친 인용문도 찾는다', () => {
  const root = document.createElement('div')
  root.innerHTML = '<p>We freeze <em>the pre-trained</em>\n weights.</p>'
  expect(findTextRange(root, 'freeze the pre-trained weights')?.toString().replace(/\s+/g, ' ')).toBe(
    'freeze the pre-trained weights',
  )
  expect(findTextRange(root, 'missing')).toBeNull()
  expect(findTextRange(root, '  ')).toBeNull()
})

it('펜 밑줄 낱말: 분석된 용어는 통째로, 흔한 말은 빼고', () => {
  expect(termsFromWords(['the', 'low', 'rank', 'matrices'], [term('low rank')])).toEqual([
    { term: 'low rank', kind: 'term' },
    { term: 'matrices', kind: 'english' },
  ])
  expect(termsFromWords(['the', 'and', 'of'], [])).toEqual([])
  expect(termsFromWords([], [])).toEqual([])
})

it('논문을 목록에서 빼도 5초 안에 되돌리면 서버에 지우라고 하지 않는다', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const paper = { id: 'p1', title: 'Widgets', authors: [], source_kind: 'pdf', source_ref: 'w.pdf',
    section_count: 2, read_count: 0, added_at: '2026-01-01', last_read_at: null }
  const server = fakeServer({
    'GET /papers': () => [paper],
    'DELETE /papers/p1': () => new Response(null, { status: 204 }),
  })
  const deleted = () => server.calls.filter((c) => c.method === 'DELETE').length
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <LibraryPage />
        <Toaster />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  const remove = () => screen.findByRole('button', { name: 'Widgets 목록에서 빼기' })

  fireEvent.click(await remove())
  expect(screen.queryByText('Widgets')).toBeNull()
  fireEvent.click(await screen.findByRole('button', { name: '되돌리기' }))
  await act(() => vi.advanceTimersByTimeAsync(6000))
  expect(deleted()).toBe(0)

  fireEvent.click(await remove())
  await act(() => vi.advanceTimersByTimeAsync(6000))
  expect(deleted()).toBe(1)
  vi.useRealTimers()
})

describe('오늘 할 일', () => {
  it('방금 넣은 안 읽은 논문보다 읽던 논문을 이어 읽게 한다', () => {
    const paper = (title: string, added_at: string, last_read_at: string | null) => ({
      id: title,
      source_kind: 'pdf' as const,
      source_ref: title,
      title,
      authors: [],
      section_count: 2,
      read_count: last_read_at ? 1 : 0,
      added_at,
      last_read_at,
    })
    const papers = [
      paper('새 논문', '2026-12-24T00:00:00Z', null),
      paper('읽던 논문', '2026-12-01T00:00:00Z', '2026-12-23T00:00:00Z'),
    ]
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <TodayPanel papers={papers} />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    const panel = screen.getByRole('region', { name: '오늘 할 일' })
    expect(panel).toHaveTextContent('이어 읽기읽던 논문')
  })
})

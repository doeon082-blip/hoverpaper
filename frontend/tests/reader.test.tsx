import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { getSettings, resetSettingsCache, updateSettings } from '@/lib/settings'
import ReaderPage from '@/pages/ReaderPage'
import { db } from '@/sync/db'
import { liveRows, write } from '@/sync/outbox'

import { analysis, fakeServer, json, PAPER, resetLocal, term } from './fakeServer'

beforeEach(async () => {
  await resetLocal()
  resetSettingsCache()
})

function open() {
  const client = new QueryClient()
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/papers/p1']}>
        <Routes>
          <Route path="/papers/:id" element={<ReaderPage />} />
        </Routes>
        <Toaster />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

/** 진짜 fetch처럼: abort(이유)를 부르면 그 이유 그대로 실패한다. */
const abortable = (init?: RequestInit) =>
  new Promise<Response>((_, reject) => {
    init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
  })

const analyzeRoute = { 'POST /papers/p1/sections/0/analyze': () => analysis() }
const refuse = (code: string, message: string) => () => json({ detail: { code, message } }, 503)
const analyzeButton = () => screen.findByRole('button', { name: '이 섹션 분석' })
const underline = () => screen.findByRole('button', { name: 'adapter 설명 열기' })
const states = async () => (await liveRows('user_term_states')).map((r) => [r.term, r.state])

describe('리더', () => {
  it('모든 섹션 분석: 모델이 없으면 멈추고 알리며, 다시 누르면 다시 해 본다', async () => {
    const down = refuse('LLM_UNAVAILABLE', '분석 모델에 연결하지 못했어요.')
    const routes: Record<string, () => unknown> = {
      'POST /papers/p1/sections/0/analyze': down,
      'POST /papers/p1/sections/1/analyze': down,
    }
    const server = fakeServer(routes)
    open()
    const button = await screen.findByRole('button', { name: '모든 섹션 분석' })
    const asked = () => server.calls.filter((c) => c.path.endsWith('/analyze')).length
    fireEvent.click(button)
    expect(await screen.findByText('분석 모델에 연결하지 못했어요.')).toBeInTheDocument()
    expect(screen.queryByText('끝까지 훑었어요.')).not.toBeInTheDocument()
    expect(asked()).toBe(1)

    routes['POST /papers/p1/sections/0/analyze'] = () => analysis(0)
    routes['POST /papers/p1/sections/1/analyze'] = () => analysis(1)
    fireEvent.click(button)
    expect(await screen.findByText('끝까지 훑었어요.')).toBeInTheDocument()
    expect(asked()).toBe(3)
  })

  it('모든 섹션 분석: 한 섹션만 실패하면 나머지는 마저 하고 몇 개인지 알린다', async () => {
    fakeServer({
      'POST /papers/p1/sections/0/analyze': refuse('BAD_OUTPUT', '답이 이상해요.'),
      'POST /papers/p1/sections/1/analyze': () => analysis(1),
    })
    open()
    fireEvent.click(await screen.findByRole('button', { name: '모든 섹션 분석' }))
    expect(
      await screen.findByText('1개 섹션은 분석하지 못했어요. 그 섹션에서 다시 눌러 주세요.'),
    ).toBeInTheDocument()
  })

  it('분석 → 밑줄 → 설명 → 상태 저장 → 되돌리기', async () => {
    fakeServer(analyzeRoute)
    open()
    fireEvent.click(await analyzeButton())
    const mark = await underline()
    expect(mark.className).toContain('hp-technical')
    fireEvent.click(mark)
    const card = (await screen.findAllByText('adapter의 뜻'))[0]
    expect(card).toBeInTheDocument()
    const group = screen.getAllByRole('group', { name: '이해 상태' })[0]
    fireEvent.click(within(group).getByRole('button', { name: '헷갈려' }))
    await waitFor(async () => expect(await states()).toEqual([['adapter', 'fuzzy']]))
    await waitFor(async () => expect((await underline()).className).toContain('hp-fuzzy'))
    fireEvent.click(await screen.findByRole('button', { name: '되돌리기' }))
    await waitFor(async () => expect(await states()).toEqual([]))
  })

  it("'알아'를 고르면 밑줄이 사라진다. 키보드 1로도 된다", async () => {
    fakeServer(analyzeRoute)
    open()
    fireEvent.click(await analyzeButton())
    fireEvent.keyDown(await underline(), { key: 'Enter' })
    fireEvent.keyDown(window, { key: '1', code: 'Digit1' })
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'adapter 설명 열기' })).toBeNull(),
    )
    expect(await states()).toEqual([['adapter', 'known']])
  })

  it('분석 중에도 읽고 다음 섹션으로 갈 수 있고, 취소할 수 있다', async () => {
    fakeServer({
      'POST /papers/p1/sections/0/analyze': () => new Promise(() => {}),
    })
    open()
    fireEvent.click(await analyzeButton())
    expect(await screen.findByRole('status', { name: '분석 중' })).toBeInTheDocument()
    expect(screen.getByText(/We freeze the weights/)).toBeInTheDocument()
    // 넓은 화면 패널과 좁은 화면 상태 줄에 하나씩(CSS가 하나만 보여 준다).
    expect(screen.getAllByRole('button', { name: '분석 취소' }).length).toBeGreaterThan(0)
    fireEvent.keyDown(window, { key: 'j', code: 'KeyJ' })
    expect(await screen.findByText('The second section text.')).toBeInTheDocument()
    expect(screen.queryByRole('status', { name: '분석 중' })).toBeNull()
  })

  it('취소는 연결 끊김이 아니다: 대기열에 담지 않는다', async () => {
    fakeServer()
    const original = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockImplementation((input, init) =>
      String(input).endsWith('/analyze') ? abortable(init) : original(input, init),
    )
    open()
    fireEvent.click(await analyzeButton())
    fireEvent.click((await screen.findAllByRole('button', { name: '분석 취소' }))[0])
    expect(await analyzeButton()).toBeInTheDocument()
    expect(screen.queryByText(/분석 대기/)).toBeNull()
    expect(await db.pending.count()).toBe(0)
  })

  it('120초가 넘으면 멈추고 다시 시도 버튼', async () => {
    fakeServer()
    const fetchMock = vi.mocked(fetch)
    const original = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation((input, init) => {
      if (!String(input).endsWith('/analyze')) return original(input, init)
      return abortable(init)
    })
    open()
    const button = await analyzeButton()
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      fireEvent.click(button)
      await act(() => vi.advanceTimersByTimeAsync(120_001))
      expect((await screen.findAllByText(/120초를 넘었어요/)).length).toBeGreaterThan(0)
      expect(screen.getAllByRole('button', { name: '다시 시도' }).length).toBeGreaterThan(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('맥이 꺼져 있으면 분석 요청이 대기열에 담긴다', async () => {
    const server = fakeServer()
    open()
    const button = await analyzeButton()
    server.offline = true
    fireEvent.click(button)
    expect((await screen.findAllByText(/분석 대기 중/)).length).toBeGreaterThan(0)
    expect(await db.pending.count()).toBe(1)
  })

  it('받아 둔 논문은 맥이 꺼져 있어도 읽힌다', async () => {
    const server = fakeServer()
    await db.papers.put(PAPER)
    server.offline = true
    open()
    expect(await screen.findByText(/We freeze the weights/)).toBeInTheDocument()
  })

  it('서버에 해설이 있으면 모델을 부르지 않고 보여 준다', async () => {
    const server = fakeServer({
      'GET /papers/p1': () => ({
        ...PAPER,
        sections: [{ ...PAPER.sections[0], analyzed: true }, PAPER.sections[1]],
      }),
      'GET /papers/p1/sections/0/analysis': () => analysis(),
    })
    open()
    expect(await underline()).toBeInTheDocument()
    expect(server.calls.some((c) => c.method === 'POST' && c.path.endsWith('/analyze'))).toBe(false)
    expect(await screen.findByText('왜 얼리는 걸까?')).toBeInTheDocument()
  })

  it('밑줄 종류를 바꾸면 영어 단어만 남는다', async () => {
    fakeServer({
      'POST /papers/p1/sections/0/analyze': () =>
        analysis(0, [term('adapter'), term('freeze', { kind: 'english' })]),
    })
    updateSettings({ highlight: 'english' })
    open()
    fireEvent.click(await analyzeButton())
    expect(await screen.findByRole('button', { name: 'freeze 설명 열기' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'adapter 설명 열기' })).toBeNull()
  })

  it('읽던 섹션에서 이어 읽고, 안내는 닫으면 다시 안 나온다', async () => {
    fakeServer()
    await db.rows.put({
      table: 'reading_position',
      key: 'p1',
      paper_id: 'p1',
      row: {
        id: 'pos',
        paper_id: 'p1',
        section_idx: 1,
        updated_at: '1800000000000-0000-a',
        device_id: 'a',
        deleted_at: null,
      },
    })
    open()
    expect(await screen.findByText('The second section text.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '알겠어요' }))
    expect(screen.queryByRole('complementary', { name: '처음 안내' })).toBeNull()
    expect(getSettings().onboarded).toBe(true)
  })

  it('신고하면 서버에 보내고 알린다', async () => {
    const server = fakeServer({ ...analyzeRoute, 'POST /reports': () => ({ ok: true }) })
    open()
    fireEvent.click(await analyzeButton())
    fireEvent.click(await underline())
    fireEvent.click((await screen.findAllByRole('button', { name: '이 설명 틀렸어' }))[0])
    expect(await screen.findByText(/신고했어요/)).toBeInTheDocument()
    expect(server.calls.find((c) => c.path === '/reports')?.body).toMatchObject({ term: 'adapter' })
  })

  it('터치 기기에서는 누르면 아래 시트가 열린다', async () => {
    const original = window.matchMedia
    window.matchMedia = (query: string) =>
      ({ ...original(query), matches: query.includes('hover: none') }) as MediaQueryList
    try {
      fakeServer(analyzeRoute)
      open()
      fireEvent.click(await analyzeButton())
      fireEvent.click(await underline())
      const sheet = await screen.findByRole('dialog')
      expect(within(sheet).getByText('adapter의 뜻')).toBeInTheDocument()
    } finally {
      window.matchMedia = original
    }
  })

  it('글을 고르면 바로 옆에서 색을 눌러 칠한다', async () => {
    fakeServer(analyzeRoute)
    open()
    const paragraph = await screen.findByText(/We freeze the weights/)
    const range = document.createRange()
    range.selectNodeContents(paragraph)
    window.getSelection()!.removeAllRanges()
    window.getSelection()!.addRange(range)
    fireEvent(document, new Event('selectionchange'))
    const bar = await screen.findByRole('toolbar', { name: '고른 글 칠하기' })
    fireEvent.click(within(bar).getByRole('button', { name: '초록 형광펜' }))
    await waitFor(async () =>
      expect(await liveRows('annotations', 'p1')).toMatchObject([
        { kind: 'highlight', color: 'green' },
      ]),
    )
  })

  it('색 막대는 여덟 색을 보여 주고 고른 색으로 저장한다', async () => {
    fakeServer(analyzeRoute)
    open()
    const paragraph = await screen.findByText(/We freeze the weights/)
    const range = document.createRange()
    range.selectNodeContents(paragraph)
    window.getSelection()!.removeAllRanges()
    window.getSelection()!.addRange(range)
    fireEvent(document, new Event('selectionchange'))
    const bar = await screen.findByRole('toolbar', { name: '고른 글 칠하기' })
    expect(within(bar).getAllByRole('button', { name: / 형광펜$/ })).toHaveLength(8)
    fireEvent.click(within(bar).getByRole('button', { name: '주황 형광펜' }))
    await waitFor(async () =>
      expect(await liveRows('annotations', 'p1')).toMatchObject([{ color: 'orange' }]),
    )
  })

  it('표시가 여러 색이면 색을 눌러 골라 본다', async () => {
    fakeServer(analyzeRoute)
    for (const [color, quote] of [['orange', 'low-rank adapter'], ['purple', 'freeze the weights']]) {
      await write('annotations', {
        paper_id: 'p1',
        page: 0,
        kind: 'highlight',
        color,
        quote,
        geometry: { view: 'text', section: 0 },
        source: 'app',
      })
    }
    open()
    fireEvent.click(await screen.findByText('내 표시 2개'))
    const filter = screen.getByRole('group', { name: '색으로 골라 보기' })
    fireEvent.click(within(filter).getByRole('button', { name: '보라 1' }))
    expect(screen.getByRole('button', { name: /freeze the weights.*으로 가기/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /low-rank adapter.*으로 가기/ })).toBeNull()
    fireEvent.click(within(filter).getByRole('button', { name: '전체 2' }))
    expect(screen.getAllByRole('button', { name: /으로 가기/ })).toHaveLength(2)
  })

  it('미리 분석을 켜면 다음 섹션도 뒤에서 분석한다', async () => {
    updateSettings({ prefetch: true })
    const server = fakeServer({
      ...analyzeRoute,
      'POST /papers/p1/sections/1/analyze': () => analysis(1),
    })
    open()
    fireEvent.click(await analyzeButton())
    await waitFor(() =>
      expect(server.calls.map((c) => c.path)).toContain('/papers/p1/sections/1/analyze'),
    )
  })

  it('내 표시를 모아 보고, 누르면 본문으로 가고, 지우면 되돌릴 수 있다', async () => {
    fakeServer(analyzeRoute)
    await write('annotations', {
      paper_id: 'p1',
      page: 0,
      kind: 'highlight',
      color: 'pink',
      quote: 'low-rank adapter',
      geometry: { view: 'text', section: 0 },
      source: 'app',
    })
    open()
    fireEvent.click(await screen.findByText('내 표시 1개'))
    expect(screen.getByRole('button', { name: /low-rank adapter.*으로 가기/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /low-rank adapter.*지우기/ }))
    await waitFor(async () => expect(await liveRows('annotations', 'p1')).toHaveLength(0))
    // 앞 테스트의 알림이 남아 있을 수 있어 '지웠어요' 알림 안의 버튼을 누른다.
    const notice = (await screen.findByText('지웠어요')).closest('li')!
    fireEvent.click(within(notice).getByRole('button', { name: '되돌리기' }))
    await waitFor(async () => expect(await liveRows('annotations', 'p1')).toHaveLength(1))
  })

  it('설명 카드에서 근거 문장을 본문에서 찾는다', async () => {
    const found = vi.fn()
    Element.prototype.scrollIntoView = found
    fakeServer({
      'POST /papers/p1/sections/0/analyze': () =>
        analysis(0, [{ ...term('adapter'), evidence: 'use a low-rank adapter', evidence_ok: true }]),
    })
    open()
    fireEvent.click(await analyzeButton())
    fireEvent.click(await underline())
    fireEvent.click((await screen.findAllByRole('button', { name: '더 보기' }))[0])
    fireEvent.click(screen.getAllByRole('button', { name: '본문에서 찾기' })[0])
    await waitFor(() => expect(found).toHaveBeenCalled())
  })

  /** 본문의 'We freeze…' 문단. '내 표시' 목록에도 같은 글이 있어 본문에서만 찾는다. */
  const inProse = () => screen.findByText(/We freeze the weights/, { selector: '[data-prose] p' })
  /** 그 문단에서 needle을(없으면 통째로) 끌어 고르고 색 바를 띄운다. */
  async function drag(needle?: string) {
    const paragraph = await inProse()
    const range = document.createRange()
    if (needle) {
      const node = paragraph.firstChild as Text
      const at = node.data.indexOf(needle)
      range.setStart(node, at)
      range.setEnd(node, at + needle.length)
    } else range.selectNodeContents(paragraph)
    window.getSelection()!.removeAllRanges()
    window.getSelection()!.addRange(range)
    fireEvent(document, new Event('selectionchange'))
    return within(await screen.findByRole('toolbar', { name: '고른 글 칠하기' }))
  }
  const colors = async () => (await liveRows('annotations', 'p1')).map((r) => r.color)

  it('겹쳐 칠하면 하나로 합쳐지고, 취소 한 번에 전 색으로 돌아온다', async () => {
    fakeServer(analyzeRoute)
    open()
    fireEvent.click((await drag()).getByRole('button', { name: '초록 형광펜' }))
    await waitFor(async () => expect(await colors()).toEqual(['green']))
    const [whole] = await liveRows('annotations', 'p1')

    fireEvent.click((await drag('freeze')).getByRole('button', { name: '분홍 형광펜' }))
    await waitFor(async () => expect(await colors()).toEqual(['pink']))
    expect((await liveRows('annotations', 'p1'))[0]!.quote).toBe(whole!.quote)

    fireEvent.click(screen.getByRole('button', { name: '취소' }))
    await waitFor(async () => expect(await colors()).toEqual(['green']))
  })

  it("칠한 글을 고르면 '지우기'가 떠서 지운다", async () => {
    fakeServer(analyzeRoute)
    open()
    const first = await drag()
    expect(first.queryByRole('button', { name: '지우기' })).not.toBeInTheDocument()
    fireEvent.click(first.getByRole('button', { name: '초록 형광펜' }))
    await waitFor(async () => expect(await colors()).toEqual(['green']))
    fireEvent.click((await drag('freeze')).getByRole('button', { name: '지우기' }))
    await waitFor(async () => expect(await colors()).toEqual([]))
  })

  it("칠한 곳을 누르면 '지우기'가 뜨고, 다른 곳을 누르면 닫힌다", async () => {
    fakeServer(analyzeRoute)
    // jsdom에는 글자 사각형이 없어 칠한 글이 (10,10)~(90,30)에 있다고 둔다.
    const rect = { left: 10, top: 10, right: 90, bottom: 30, width: 80, height: 20 }
    Range.prototype.getClientRects = () => [rect] as unknown as DOMRectList
    try {
      open()
      fireEvent.click((await drag()).getByRole('button', { name: '노랑 형광펜' }))
      await waitFor(async () => expect(await colors()).toEqual(['yellow']))
      const paragraph = await inProse()
      const bar = () => screen.queryByRole('toolbar', { name: '고른 글 칠하기' })

      // 저장한 것이 화면 목록에 들어오기까지 틈이 있어, 뜰 때까지 눌러 본다.
      await waitFor(() => {
        fireEvent.click(paragraph, { clientX: 50, clientY: 20 })
        expect(bar()).toBeInTheDocument()
      })
      fireEvent.pointerDown(document.body)
      expect(bar()).not.toBeInTheDocument()

      fireEvent.click(paragraph, { clientX: 200, clientY: 200 })
      expect(bar()).not.toBeInTheDocument()
      fireEvent.click(paragraph, { clientX: 50, clientY: 20 })
      expect(bar()).toBeInTheDocument()
      fireEvent.pointerDown(document.body)
      expect(bar()).not.toBeInTheDocument()

      fireEvent.click(paragraph, { clientX: 50, clientY: 20 })
      fireEvent.click(within(bar()!).getByRole('button', { name: '지우기' }))
      await waitFor(async () => expect(await colors()).toEqual([]))
    } finally {
      delete (Range.prototype as Partial<Range>).getClientRects
    }
  })

  it('눌린 상태를 다시 누르면 표시가 풀리고, 되돌리면 살아난다', async () => {
    fakeServer(analyzeRoute)
    open()
    fireEvent.click(await analyzeButton())
    fireEvent.click(await underline())
    const unknown = () =>
      within(screen.getAllByRole('group', { name: '이해 상태' })[0]).getByRole('button', {
        name: '몰라',
      })
    fireEvent.click(unknown())
    await waitFor(async () => expect(await states()).toEqual([['adapter', 'unknown']]))
    await waitFor(() => expect(unknown()).toHaveAttribute('aria-pressed', 'true'))
    fireEvent.click(unknown())
    await waitFor(async () => expect(await states()).toEqual([]))
    const notice = (await screen.findByText("'adapter' 표시를 지웠어요")).closest('li')!
    fireEvent.click(within(notice).getByRole('button', { name: '되돌리기' }))
    await waitFor(async () => expect(await states()).toEqual([['adapter', 'unknown']]))
  })

  it('신고 버튼은 여러 번 눌러도 한 번만 보낸다', async () => {
    const server = fakeServer({ ...analyzeRoute, 'POST /reports': () => ({ ok: true }) })
    open()
    fireEvent.click(await analyzeButton())
    fireEvent.click(await underline())
    const report = (await screen.findAllByRole('button', { name: '이 설명 틀렸어' }))[0]
    fireEvent.click(report)
    fireEvent.click(report)
    expect((await screen.findAllByRole('button', { name: '신고했어요' }))[0]).toBeDisabled()
    expect(server.calls.filter((c) => c.path === '/reports')).toHaveLength(1)
  })
})

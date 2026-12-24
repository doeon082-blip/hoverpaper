import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { Toaster } from 'sonner'
import { describe, expect, it, vi } from 'vitest'

import { ExplainPractice } from '@/components/reader/ExplainPractice'
import { ImportMarks } from '@/components/reader/ImportMarks'
import { ComprehensionCheck } from '@/components/reader/StudyAids'
import { api } from '@/lib/api'
import { isPlainRemote, withScheme } from '@/lib/network'
import { rehypeRefs } from '@/lib/reader/rehypeRefs'
import { recordReview, withoutUnsent } from '@/lib/review'
import { hitLink } from '@/lib/searchLink'
import ReviewPage from '@/pages/ReviewPage'
import type { ExplainResult, StudyCard } from '@/lib/types'
import { db } from '@/sync/db'

import { fakeServer, resetLocal } from './fakeServer'

const card = (term: string): StudyCard => ({
  term,
  kind: 'term',
  front: term,
  back: '',
  detail: '',
  paper_id: null,
  paper_title: '',
  section_idx: null,
  wrong_answer: null,
  due_at: null,
})

describe('복습 기록', () => {
  it('끊겨 있어도 보낼 목록에 쌓고, 맞힌 카드는 다시 내지 않는다(틀린 카드는 남긴다)', async () => {
    await recordReview('adapter', 'term', 'good')
    await recordReview('lora', 'term', 'again', '  모름  ')
    const queued = await db.outbox.filter((e) => e.table === 'review_log').toArray()
    expect(queued.map((e) => e.row.grade)).toEqual(['good', 'again'])
    expect(queued[1].row.answer).toBe('모름')
    const cards = [card('adapter'), card('lora'), card('other')]
    expect((await withoutUnsent(cards)).map((c) => c.term)).toEqual(['lora', 'other'])
  })
})

describe('참고문헌 번호', () => {
  it('있는 번호만 누를 수 있게 감싸고 코드는 건드리지 않는다', () => {
    const text = (value: string) => ({ type: 'text', value })
    const code = { type: 'element', tagName: 'code', children: [text('a[1]')] }
    const tree = { type: 'root', children: [text('see [1, 3] and [9]'), code] }
    rehypeRefs({ count: 3 })(tree)
    const cites = tree.children.filter((c) => 'tagName' in c && c.tagName === 'cite')
    expect(cites).toHaveLength(2)
    const joined = tree.children
      .slice(0, -1)
      .map((c) => ('value' in c ? c.value : (c as typeof code).children[0].value))
      .join('')
    expect(joined).toBe('see [1, 3] and [9]')
    expect(code.children).toHaveLength(1)
  })
})

describe('검색 결과 주소', () => {
  it('종류에 따라 그 자리를 주소에 담는다', () => {
    const base = { paper_id: 'p', paper_title: 'P', text: 'we argue', page: null }
    expect(hitLink({ ...base, kind: 'highlight', ref_id: 'h1', section_idx: null })).toBe(
      '/papers/p?mark=h1',
    )
    expect(hitLink({ ...base, kind: 'term', ref_id: 'p:lora', section_idx: 2 })).toBe(
      '/papers/p?q=lora&section=2',
    )
    expect(hitLink({ ...base, kind: 'phrase', ref_id: 'x', section_idx: null })).toBe(
      '/papers/p?q=we+argue',
    )
  })
})

describe('설명 연습', () => {
  it('근거가 확인된 피드백만 본문으로 갈 수 있고, 아니면 믿지 말라고 알린다', async () => {
    const reply = {
      feedback: [
        { kind: 'good', text: '얼리는 걸 잘 짚었어요.', evidence: 'We freeze.', evidence_ok: true },
        { kind: 'wrong', text: '속도 이야기는 없어요.', evidence: 'x', evidence_ok: false },
      ],
      evidence: ['We freeze.'],
    }
    vi.spyOn(api, 'explain').mockResolvedValue(reply as ExplainResult)
    const show = vi.fn()
    render(<ExplainPractice paperId="p" idx={0} onShowEvidence={show} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '내 말로 설명 연습' }))
    const send = screen.getByRole('button', { name: '피드백 받기' })
    expect(send).toBeDisabled()
    expect(screen.queryByRole('button', { name: '말로 하기' })).toBeNull() // 인식이 없는 환경
    await user.type(screen.getByLabelText('내 설명'), '가중치를 얼려 두고 작은 부분만 배운다')
    await user.click(send)
    expect(await screen.findAllByRole('button', { name: '본문에서 찾기' })).toHaveLength(1)
    expect(screen.getByText(/믿지 말고 원문을 보세요/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '본문에서 찾기' }))
    expect(show).toHaveBeenCalledWith('We freeze.')
  })
})

describe('복습 화면', () => {
  it('점수 버튼을 빠르게 두 번 눌러도 기록은 한 번만 남는다', async () => {
    await resetLocal()
    fakeServer({
      'GET /study/due': () => [card('adapter'), card('other')],
      'GET /study/stats': () => ({
        question_accuracy: null,
        days_to_known: null,
        retention: null,
        streak: 0,
        sections_today: 0,
      }),
    })
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <ReviewPage />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    fireEvent.click(await screen.findByRole('button', { name: '떠올렸어 · 답 보기' }))
    const good = screen.getByRole('button', { name: '알맞음' })
    fireEvent.click(good)
    fireEvent.click(good)
    await screen.findByText('2 / 2')
    await new Promise((resolve) => setTimeout(resolve, 100))
    const sent = await db.outbox.filter((e) => e.table === 'review_log').count()
    const logged = await db.rows.where('table').equals('review_log').count()
    expect([logged, sent <= 1]).toEqual([1, true])
  })
})

describe('다른 앱 필기 가져오기', () => {
  it('가져온 개수를 알리고, 주석이 없으면 이유를 말한다', async () => {
    const send = vi.spyOn(api, 'importMarks').mockResolvedValue({ found: 2, imported: 2 })
    render(<ImportMarks paperId="p" />)
    const user = userEvent.setup()
    const file = new File(['%PDF-'], 'noted.pdf', { type: 'application/pdf' })
    await user.upload(screen.getByLabelText('필기한 PDF 고르기'), file)
    expect(await screen.findByText('표시 2개를 가져왔어요.')).toBeInTheDocument()
    expect(send).toHaveBeenCalledWith('p', file)
    send.mockResolvedValue({ found: 0, imported: 0 })
    await user.upload(screen.getByLabelText('필기한 PDF 고르기'), file)
    expect(await screen.findByText(/주석을 찾지 못했어요/)).toBeInTheDocument()
  })
})

describe('평문 연결 경고', () => {
  it('앞부분 없이 적은 서버 주소에는 http를 붙인다', () => {
    expect(withScheme(' 192.168.0.5:8000 ')).toBe('http://192.168.0.5:8000')
    expect(withScheme('HTTPS://mac.example')).toBe('HTTPS://mac.example')
    expect(withScheme('  ')).toBe('')
  })

  it('집 와이파이의 http만 경고하고, 이 컴퓨터·Tailscale·https는 아니다', () => {
    const plain = ['http://192.168.0.5:8000', 'http://10.0.0.2:8000', 'http://100.1.2.3:8000']
    const safe = [
      'http://localhost:8000',
      'http://127.0.0.1:8000',
      'http://100.101.102.103:8000',
      'http://mac.tail1234.ts.net:8000',
      'https://mac.example',
      '',
    ]
    expect(plain.map(isPlainRemote)).toEqual(plain.map(() => true))
    expect(safe.map(isPlainRemote)).toEqual(safe.map(() => false))
  })
})

const stats = {
  question_accuracy: null,
  days_to_known: null,
  retention: null,
  streak: 0,
  sections_today: 0,
}

function review() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <ReviewPage />
        <Toaster />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const undoIn = async (text: string) =>
  within((await screen.findByText(text)).closest('li')!).getByRole('button', { name: '되돌리기' })

describe('잘못 누른 것 되돌리기', () => {
  it('복습 점수를 되돌리면 그 카드가 다시 나오고 기록이 남지 않는다', async () => {
    await resetLocal()
    fakeServer({
      'GET /study/due': () => [card('adapter'), card('other')],
      'GET /study/stats': () => stats,
    })
    review()
    fireEvent.click(await screen.findByRole('button', { name: '떠올렸어 · 답 보기' }))
    fireEvent.click(screen.getByRole('button', { name: '알맞음' }))
    await screen.findByText('2 / 2') // 적고 다음 카드로 넘어간 뒤에 되돌린다.
    fireEvent.click(await undoIn("'알맞음'(으)로 남겼어요"))
    expect(await screen.findByText('1 / 2')).toBeInTheDocument()
    expect(await db.rows.where('table').equals('review_log').count()).toBe(0)
    expect(await db.outbox.count()).toBe(0)
  })

  it('학술 표현을 지우고 되돌린다', async () => {
    await resetLocal()
    const phrase = {
      id: 'ph1',
      phrase: 'to this end',
      meaning: '이를 위해',
      example: null,
      paper_id: null,
      paper_title: '',
    }
    fakeServer({ 'GET /study/due': () => [], 'GET /study/phrases': () => [phrase] })
    review()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('tab', { name: '학술 표현' }))
    await user.click(await screen.findByRole('button', { name: "'to this end' 지우기" }))
    await waitFor(() => expect(screen.queryByText('이를 위해')).toBeNull())
    const gone = await db.rows.get(['phrases', 'ph1'])
    expect(gone?.row.deleted_at).toBeTruthy()
    fireEvent.click(await undoIn("'to this end' 표현을 지웠어요"))
    expect(await screen.findByText('이를 위해')).toBeInTheDocument()
  })

  it('이해 확인 점수는 두 번 눌러도 한 번만 남는다', async () => {
    await resetLocal()
    render(<ComprehensionCheck id="q:p1:0" question="왜 얼리는 걸까?" />)
    fireEvent.click(screen.getByRole('button', { name: /이해 확인 질문 풀기/ }))
    const good = screen.getByRole('button', { name: '설명할 수 있었어' })
    fireEvent.click(good)
    fireEvent.click(good)
    await screen.findByText('기록했어요.')
    expect(await db.rows.where('table').equals('review_log').count()).toBe(1)
  })
})

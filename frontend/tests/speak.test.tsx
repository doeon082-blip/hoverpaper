import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SpeakSelection } from '@/components/SpeakSelection'
import { api } from '@/lib/api'
import { chunks, languageOf, speak, speakable, stopSpeaking } from '@/lib/speak'
import VocabPage from '@/pages/VocabPage'

class Utterance {
  text: string
  lang = ''
  rate = 1
  voice: { name: string } | null = null
  onend: (() => void) | null = null
  onerror: (() => void) | null = null
  constructor(text: string) {
    this.text = text
  }
}

const voice = (name: string, lang: string, localService: boolean) => ({ name, lang, localService })
let spoken: Utterance[] = []
const cancel = vi.fn()

beforeEach(() => {
  spoken = []
  vi.stubGlobal('SpeechSynthesisUtterance', Utterance)
  vi.stubGlobal('speechSynthesis', {
    speak: (u: Utterance) => spoken.push(u),
    cancel,
    getVoices: () => [
      voice('Cloud English', 'en-US', false),
      voice('Albert', 'en-US', true),
      voice('Samantha', 'en-US', true),
      voice('Yuna', 'ko-KR', true),
    ],
  })
})
afterEach(() => {
  act(() => stopSpeaking())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('읽을 글 다듬기', () => {
  it('수식·링크 주소·인용 번호·표 선은 빼고 낱말만 남긴다', () => {
    const markdown =
      '## Method\nWe use **rank** $r$ here [3, 4]. $$W = BA$$ See [the code](https://x.test/a).\n' +
      '| a | b |\n|---|---|\nIt costs \\$5 and $\\frac{1}{2}$ more.'
    expect(speakable(markdown).replace(/\s+/g, ' ')).toBe(
      'Method We use rank r here. See the code. a b It costs $5 and more.',
    )
  })

  it("표의 첫 칸이 '#'으로 시작해도 제목처럼 남기지 않는다", () => {
    expect(speakable('|  | # of Parameters | 18M |')).toBe('of Parameters 18M')
  })

  it('문장마다 나누고 아주 긴 문장은 낱말에서 끊는다', () => {
    expect(chunks('One. 둘이에요. Three?')).toEqual(['One.', '둘이에요.', 'Three?'])
    const long = chunks('word '.repeat(100))
    expect(long.length).toBeGreaterThan(1)
    expect(long.every((part) => part.length <= 180)).toBe(true)
    expect([languageOf('가중치 weight'), languageOf('weight')]).toEqual(['ko-KR', 'en-US'])
  })
})

describe('읽어 주기', () => {
  it('언어마다 기기에 든 목소리를 고르고, 새로 읽으면 앞의 것을 멈춘다', () => {
    speak('We freeze the weights. 가중치를 얼려요.')
    expect(spoken.map((u) => [u.lang, u.voice?.name, u.rate])).toEqual([
      ['en-US', 'Samantha', 0.9],
      ['ko-KR', 'Yuna', 1],
    ])
    speak('weights')
    expect(cancel).toHaveBeenCalled()
    expect(spoken.at(-1)?.text).toBe('weights')
  })

  it('글을 고르면 듣기 버튼이 뜨고, 읽는 동안에는 멈추기가 된다', async () => {
    render(
      <MemoryRouter>
        <p>low rank matrices</p>
        <SpeakSelection />
      </MemoryRouter>,
    )
    expect(screen.queryByRole('button', { name: '고른 글 듣기' })).toBeNull()
    act(() => {
      window.getSelection()?.selectAllChildren(screen.getByText('low rank matrices'))
      document.dispatchEvent(new Event('selectionchange'))
    })
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '고른 글 듣기' }))
    expect(spoken.map((u) => u.text)).toEqual(['low rank matrices'])
    await user.click(screen.getByRole('button', { name: '읽기 멈추기' }))
    expect(cancel).toHaveBeenCalled()
  })

  it('단어장에서 낱말을 누르면 읽어 주고 뜻·예문·논문 속 문장을 편다', async () => {
    vi.spyOn(api, 'vocab').mockResolvedValue([
      {
        term: 'freeze',
        kind: 'term',
        short_def: '값을 바꾸지 않게 고정해요',
        in_paper: '원래 가중치를 고정해요',
        pronunciation: '프리즈',
        example: 'We freeze the layer.',
        evidence: 'We freeze the original weights.',
        state: 'fuzzy',
        paper_count: 1,
        paper_titles: ['Alpha'],
      },
    ])
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <VocabPage />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    const user = userEvent.setup()
    await user.click(await screen.findByRole('tab', { name: '전문 용어' }))
    await user.click(screen.getByRole('button', { name: '전체' }))
    expect(screen.queryByText('We freeze the layer.')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'freeze', exact: true }))
    expect(spoken.map((u) => u.text)).toEqual(['freeze'])
    expect(screen.getByText('We freeze the layer.')).toBeInTheDocument()
    expect(screen.getByText('We freeze the original weights.')).toBeInTheDocument()
    expect(screen.getByText('[프리즈]')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '예문 듣기' }))
    expect(spoken.at(-1)?.text).toBe('We freeze the layer.')
  })
})

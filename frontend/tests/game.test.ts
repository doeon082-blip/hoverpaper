import { describe, expect, it } from 'vitest'

import { PAIRS, pickRound } from '@/lib/game'
import { gloss } from '@/lib/text'
import type { VocabEntry } from '@/lib/types'

const entry = (term: string, short_def = `${term} 뜻`, state: VocabEntry['state'] = null) => ({
  term,
  kind: 'term' as const,
  short_def,
  in_paper: '',
  state,
  paper_count: 1,
  paper_titles: [],
})

describe('짝 맞추기 한 판', () => {
  it('헷갈리는 말을 먼저 넣고, 아는 말·뜻 없는 말·같은 뜻은 뺀다', () => {
    const vocab = [
      ...['a', 'b', 'c', 'd', 'e', 'f'].map((t) => entry(t)),
      entry('weak', 'weak 뜻', 'unknown'),
      entry('known', 'known 뜻', 'known'),
      entry('empty', ''),
      entry('twin', 'weak 뜻'),
    ]
    const round = pickRound(vocab, () => 0.5)
    const terms = round.map((v) => v.term)
    expect(round).toHaveLength(PAIRS)
    expect(terms[0]).toBe('weak')
    expect(terms).not.toContain('known')
    expect(terms).not.toContain('empty')
    expect(new Set(round.map((v) => v.short_def)).size).toBe(PAIRS)
  })
})

describe('놀이의 뜻', () => {
  it('낱말의 한글 이름표를 떼고 보여 준다(붙여 쓴 쌍점은 그대로)', () => {
    expect(gloss('파인튜닝: 사전 학습된 모델을 다듬는 과정')).toBe('사전 학습된 모델을 다듬는 과정')
    expect(gloss('손실 함수(loss)： 틀린 정도를 재는 식')).toBe('틀린 정도를 재는 식')
    expect(gloss('비율이 3:1인 혼합')).toBe('비율이 3:1인 혼합')
  })

  it('이름표만 다른 두 뜻은 같은 뜻으로 본다', () => {
    const round = pickRound([entry('a', '가: 같은 설명'), entry('b', '나: 같은 설명')], () => 0.5)
    expect(round).toHaveLength(1)
  })
})

describe('테마', () => {
  it('흑백 반전은 어두운 색에 흑백을 겹치고, 모르는 값은 종이로 돌아간다', async () => {
    const { applyTheme, resolveTheme } = await import('@/lib/theme')
    applyTheme('mono-dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(document.documentElement.classList.contains('mono')).toBe(true)
    applyTheme('sea')
    expect(document.documentElement.className).toBe('sea')
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('없는값' as never, true)).toBe('light')
  })
})

import { describe, expect, it } from 'vitest'

import { compileTerms, findHighlights } from '@/lib/highlight'
import { rehypeTerms } from '@/lib/reader/rehypeTerms'
import type { Term } from '@/lib/types'
import { termsFromWords } from '@/pdf/words'

const term = (name: string, kind: Term['kind'] = 'term'): Term => ({
  term: name,
  kind,
  short_def: 'd',
  in_paper: '',
  analogy: null,
  evidence: '',
  evidence_ok: true,
  pronunciation: null,
  example: null,
})

const found = (text: string, names: string[], hidden: string[] = []) =>
  findHighlights(text, names.map((n) => term(n)), new Set(hidden)).map((r) =>
    text.slice(r.start, r.end),
  )

describe('findHighlights', () => {
  it('겹치면 긴 용어가 이긴다(뒤에서 시작해도)', () => {
    expect(found('neural network models', ['neural network', 'network models here', 'network'])).toEqual([
      'neural network',
    ])
    expect(found('a big red dog house', ['big red', 'red dog house'])).toEqual(['red dog house'])
  })

  it('낱말 경계만, 대소문자 무시, 하이픈과 공백은 같게', () => {
    expect(found('Attention in attentions; ATTENTION를', ['attention'])).toEqual(['Attention', 'ATTENTION'])
    expect(found('self attention and Self-Attention', ['self-attention'])).toEqual([
      'self attention',
      'Self-Attention',
    ])
    expect(found('C++ (LoRA)', ['c++', 'lora'])).toEqual(['C++', 'LoRA'])
  })

  it('아는 용어는 표시하지 않는다', () => {
    expect(found('adapter layer', ['adapter', 'layer'], ['adapter'])).toEqual(['layer'])
  })

  it('5만 자와 용어 40개를 50ms 안에 처리한다', () => {
    const names = Array.from({ length: 40 }, (_, i) => `concept${i}`)
    let text = ''
    for (let i = 0; text.length < 53_000; i++) text += `concept${i % 40} and more. `
    const terms = names.map((n) => term(n))
    findHighlights('warm up', terms, new Set())
    const started = performance.now()
    const ranges = findHighlights(text, terms, new Set())
    const elapsed = performance.now() - started
    expect(ranges.length).toBeGreaterThan(2000)
    expect(elapsed).toBeLessThan(50)
  })
})

describe('rehypeTerms', () => {
  it('수식·코드·링크 안은 건드리지 않는다', () => {
    const text = (value: string) => ({ type: 'text', value })
    const element = (tagName: string, value: string) => ({
      type: 'element',
      tagName,
      children: [text(value)],
    })
    const tree = {
      type: 'root',
      children: [
        {
          type: 'element',
          tagName: 'p',
          children: [text('rank of '), element('code', 'rank'), element('a', 'rank')],
        },
        element('pre', 'rank'),
      ],
    }
    rehypeTerms({ matchers: compileTerms([term('rank')], new Set()) })(tree)
    const html = JSON.stringify(tree)
    expect(html.match(/"mark"/g)).toHaveLength(1)
  })
})

describe('반복 밑줄', () => {
  const marks = (words: string, names: string[]) => {
    const tree = {
      type: 'root',
      children: [{ type: 'element', tagName: 'p', children: [{ type: 'text', value: words }] }],
    }
    rehypeTerms({ matchers: compileTerms(names.map((n) => term(n)), new Set()) })(tree)
    const paragraph = tree.children[0] as { children: { tagName?: string; properties?: object }[] }
    return paragraph.children.filter((c) => c.tagName === 'mark').map((c) => c.properties)
  }

  it('같은 용어는 섹션에서 처음만 새 밑줄이고 뒤는 반복으로 표시한다', () => {
    expect(marks('rank then rank and Rank', ['rank'])).toEqual([
      { dataTerm: 'rank' },
      { dataTerm: 'rank', dataRepeat: 'true' },
      { dataTerm: 'rank', dataRepeat: 'true' },
    ])
  })

  it('한 섹션의 새 밑줄은 12개까지', () => {
    const names = Array.from({ length: 14 }, (_, i) => `word${String.fromCharCode(97 + i)}`)
    const fresh = marks(names.join(' '), names).filter((p) => !('dataRepeat' in p!))
    expect(fresh).toHaveLength(12)
  })
})

it('약어로 나와도 원어에 고른 상태를 따른다', () => {
  const lora = { ...term('LoRA'), key: 'low-rank adaptation' }
  expect(findHighlights('We use LoRA.', [lora], new Set(['low-rank adaptation']))).toEqual([])
  expect(findHighlights('We use LoRA.', [lora], new Set())).toHaveLength(1)
  expect(termsFromWords(['LoRA'], [lora])).toEqual([{ term: 'low-rank adaptation', kind: 'term' }])
})

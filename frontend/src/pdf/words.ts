/** 펜 밑줄 아래 낱말 → '헷갈려'에 담을 용어·단어. 순수 함수. */

import { findHighlights, termKey } from '@/lib/highlight'
import type { Term, TermKind } from '@/lib/types'

const STOPWORDS = new Set(
  (
    'the and for are but not you all any can had her was one our out has him his how its may new now ' +
    'old see two who did get use with that this from they have been were each which their there will ' +
    'would about into than then them these some such only over also more most other between after ' +
    'where when what while both does here just like very via using used based shown'
  ).split(' '),
)

export function termsFromWords(
  words: string[],
  terms: Term[],
): { term: string; kind: TermKind }[] {
  if (words.length === 0) return []
  const line = words.join(' ')
  const found: { term: string; kind: TermKind }[] = []
  const covered: [number, number][] = []
  // 분석에 나온 여러 낱말 용어가 통째로 밑줄 안에 있으면 그것 하나로 담는다.
  for (const { start, end, term } of findHighlights(line, terms, new Set())) {
    covered.push([start, end])
    found.push({ term: termKey(term.term), kind: term.kind })
  }
  let offset = 0
  for (const word of words) {
    const start = offset
    offset += word.length + 1
    if (covered.some(([a, b]) => start >= a && start < b)) continue
    const clean = word.toLowerCase().replace(/^[^a-z]+|[^a-z]+$/g, '')
    if (clean.length < 3 || STOPWORDS.has(clean)) continue
    found.push({ term: clean, kind: 'english' })
  }
  return [...new Map(found.map((f) => [f.term, f])).values()]
}

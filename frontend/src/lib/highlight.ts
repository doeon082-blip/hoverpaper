/**
 * 본문에서 용어 자리를 찾는 순수 함수.
 * 규칙: 겹치면 긴 용어 우선, 낱말 경계만, 대소문자 무시, 아는 용어(hidden)는 뺀다.
 */

import type { Term } from './types'

export interface Range {
  start: number
  end: number
  term: Term
}

export interface Matcher {
  term: Term
  pattern: RegExp
  length: number
}

export function termKey(term: string): string {
  return term.trim().toLowerCase().replace(/\s+/g, ' ')
}

/** '알아/헷갈려/몰라'를 찾고 저장하는 이름. */
export function stateKey(term: Term): string {
  return term.key || termKey(term.term)
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** 용어마다 정규식을 한 번만 만든다. 긴 용어가 먼저 오게 정렬. */
export function compileTerms(terms: Term[], hidden: ReadonlySet<string>): Matcher[] {
  const seen = new Set<string>()
  const matchers: Matcher[] = []
  for (const term of terms) {
    const key = termKey(term.term)
    if (key.length < 2 || seen.has(key) || hidden.has(stateKey(term))) continue
    seen.add(key)
    // 'self attention'·'self-attention'·줄바꿈을 같은 것으로 본다.
    const body = key.split(/[\s-]+/).map(escapeRegExp).join('[\\s-]+')
    // 영문·숫자만 경계로 봐야 "LoRA를"처럼 조사가 붙어도 잡힌다.
    matchers.push({
      term,
      pattern: new RegExp(`(?<![A-Za-z0-9])${body}(?![A-Za-z0-9])`, 'gi'),
      length: key.length,
    })
  }
  return matchers.sort((a, b) => b.length - a.length)
}

/** 겹치지 않는 구간을 시작 위치 순으로 유지한다(이진 탐색이라 구간이 많아도 빠르다). */
export function findRanges(text: string, matchers: Matcher[]): Range[] {
  const accepted: Range[] = []
  for (const { term, pattern } of matchers) {
    pattern.lastIndex = 0
    for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
      const start = match.index
      const end = start + match[0].length
      let low = 0
      let high = accepted.length
      while (low < high) {
        const middle = (low + high) >> 1
        if (accepted[middle].start < start) low = middle + 1
        else high = middle
      }
      const before = accepted[low - 1]
      const after = accepted[low]
      if ((before && before.end > start) || (after && after.start < end)) continue
      accepted.splice(low, 0, { start, end, term })
    }
  }
  return accepted
}

export function findHighlights(text: string, terms: Term[], hidden: ReadonlySet<string>): Range[] {
  return findRanges(text, compileTerms(terms, hidden))
}

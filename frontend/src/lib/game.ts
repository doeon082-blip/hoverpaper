/** 짝 맞추기 놀이의 한 판 고르기. 화면과 떼어 두어 따로 검사한다. */

import { gloss } from '@/lib/text'
import type { VocabEntry } from '@/lib/types'

export const PAIRS = 5

export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** 아는 말은 빼고, 아직 모르는 말을 앞에 두고 섞는다. */
function weakFirst(vocab: VocabEntry[], random: () => number): VocabEntry[] {
  const usable = vocab.filter((v) => v.state !== 'known')
  return [
    ...shuffle(usable.filter((v) => v.state !== null), random),
    ...shuffle(usable.filter((v) => v.state === null), random),
  ]
}

/** 같은 낱말은 하나만(대소문자 무시). */
function unique(vocab: VocabEntry[]): VocabEntry[] {
  return [...new Map(vocab.map((v) => [v.term.toLowerCase(), v])).values()]
}

/** 뜻이 있고 서로 다른 낱말만. 아직 모르는 말을 먼저 섞어 넣는다. */
export function pickRound(
  vocab: VocabEntry[],
  random: () => number = Math.random,
  count: number = PAIRS,
): VocabEntry[] {
  const meanings = new Set<string>()
  const words = new Set<string>()
  const round: VocabEntry[] = []
  for (const entry of weakFirst(vocab.filter((v) => v.short_def), random)) {
    const word = entry.term.toLowerCase()
    const meaning = gloss(entry.short_def)
    if (meanings.has(meaning) || words.has(word)) continue
    meanings.add(meaning)
    words.add(word)
    round.push(entry)
    if (round.length === count) break
  }
  return round
}

// 받아쓰기: 식이나 기호는 듣고 쓸 수 없어 영어 낱말·짧은 구만.
const SPELLABLE = /^[A-Za-z][A-Za-z' -]{2,31}$/

export function pickDictation(
  vocab: VocabEntry[],
  random: () => number = Math.random,
  count: number = PAIRS,
): VocabEntry[] {
  const words = unique(vocab.filter((v) => v.short_def && SPELLABLE.test(v.term)))
  return weakFirst(words, random).slice(0, count)
}

export function sameSpelling(typed: string, answer: string): boolean {
  const plain = (text: string) => text.toLowerCase().replace(/[^a-z]/g, '')
  return plain(typed) !== '' && plain(typed) === plain(answer)
}

export interface ClozeQuestion {
  term: string
  /** 낱말 자리를 _____로 비운 논문 문장. */
  sentence: string
  meaning: string
  choices: string[]
}

/** 문장에서 낱말(복수형 포함)을 비운다. 없으면 null. */
function blankOut(sentence: string, term: string): string | null {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // 뒤돌아보기는 오래된 사파리에 없어 앞 글자를 잡아서 되돌려 놓는다.
  const found = new RegExp(`(^|[^A-Za-z])${escaped}(?:e?s)?(?![A-Za-z])`, 'gi')
  const out = sentence.replace(found, '$1_____')
  return out === sentence ? null : out
}

/** 논문에서 뽑은 문장으로 만드는 4지선다. 보기는 다른 낱말, 같은 종류를 먼저. */
export function clozeQuestions(
  vocab: VocabEntry[],
  random: () => number = Math.random,
  count: number = PAIRS,
): ClozeQuestion[] {
  const words = unique(vocab)
  const out: ClozeQuestion[] = []
  for (const entry of weakFirst(words.filter((v) => v.short_def && v.evidence), random)) {
    const sentence = blankOut(entry.evidence ?? '', entry.term)
    if (!sentence) continue
    const answer = entry.term.toLowerCase()
    // 문장에 나오는 말이나 답과 겹치는 말은 답이 둘로 보여 뺀다.
    const others = words.filter((v) => {
      const word = v.term.toLowerCase()
      return !word.includes(answer) && !answer.includes(word) && !blankOut(sentence, v.term)
    })
    const pool = [
      ...shuffle(others.filter((v) => v.kind === entry.kind), random),
      ...shuffle(others.filter((v) => v.kind !== entry.kind), random),
    ]
    if (pool.length < 3) continue
    const choices = [entry.term, ...pool.slice(0, 3).map((v) => v.term)]
    out.push({
      term: entry.term,
      sentence,
      meaning: gloss(entry.short_def),
      choices: shuffle(choices, random),
    })
    if (out.length === count) break
  }
  return out
}

// 놀이별 최고 기록. 공부 기록과 따로, 이 기기에만 둔다.
const BEST = 'hp.best.'

export function bestScore(game: string): number {
  try {
    return Number(localStorage.getItem(BEST + game)) || 0
  } catch {
    return 0
  }
}

export function saveScore(game: string, score: number): void {
  if (score <= bestScore(game)) return
  try {
    localStorage.setItem(BEST + game, String(score))
  } catch {
    // 저장이 막힌 브라우저에서는 기록만 남지 않는다.
  }
}


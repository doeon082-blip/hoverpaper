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

/** 뜻이 있고 서로 다른 낱말만. 아직 모르는 말을 먼저 섞어 넣는다. */
export function pickRound(
  vocab: VocabEntry[],
  random: () => number = Math.random,
  count: number = PAIRS,
): VocabEntry[] {
  const usable = vocab.filter((v) => v.short_def && v.state !== 'known')
  const weak = shuffle(usable.filter((v) => v.state !== null), random)
  const rest = shuffle(usable.filter((v) => v.state === null), random)
  const meanings = new Set<string>()
  const words = new Set<string>()
  const round: VocabEntry[] = []
  for (const entry of [...weak, ...rest]) {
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

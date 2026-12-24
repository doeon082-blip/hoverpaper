/** 고른 낱말의 뜻: 저장해 둔 맥 해설 → 저장해 둔 폰 답 → 폰 모델 → 안 되면 맥 연결 대기. */

import { api } from '@/lib/api'
import { termKey } from '@/lib/highlight'
import type { Level, Term } from '@/lib/types'
import { analysisKey, db } from '@/sync/db'
import { refreshCounts } from '@/sync/engine'

import { askPhone } from './model'
import { easyPrompt, guessKind, parseAnswer, sentenceAround, wordPrompt } from './prompt'

export interface WordQuestion {
  paperId: string
  idx: number
  level: Level
  word: string
  /** 낱말이 든 문단. 그 문장만 모델에 넘긴다. */
  paragraph: string
  /** 이 기기에 저장해 둔 맥 해설의 용어. */
  terms: Term[]
  /** 이 섹션의 해설이 이 기기에 있는지. 없으면 맥이 돌아올 때 분석한다. */
  analyzed: boolean
}

export type Defined = { term: Term; phone: boolean } | { reason: string }

async function waitForMac({ paperId, idx, level }: WordQuestion): Promise<void> {
  await db.pending.put({ key: analysisKey(paperId, idx, level), paper_id: paperId, idx, level })
  await refreshCounts()
}

export async function defineWord(question: WordQuestion): Promise<Defined> {
  const { word, terms } = question
  const wanted = termKey(word)
  const known = terms.find(
    (term) => termKey(term.term) === wanted || (term.key ? termKey(term.key) === wanted : false),
  )
  if (known) return { term: known, phone: false }
  // 폰 답은 임시라, 맥이 돌아오면 맥 해설로 바뀌게 분석을 걸어 둔다.
  if (!question.analyzed) await waitForMac(question)
  const key = `${question.paperId}:${question.idx}:${wanted}`
  const note = await db.phone.get(key)
  if (note) return { term: note.term, phone: true }
  const kind = guessKind(word)
  try {
    const answer = await askPhone(wordPrompt(word, sentenceAround(question.paragraph, word)), (raw) =>
      parseAnswer(raw, kind),
    )
    const term: Term = {
      ...answer,
      term: word,
      in_paper: '',
      analogy: null,
      evidence: '',
      evidence_ok: false,
    }
    await db.phone.put({ key, paper_id: question.paperId, term })
    return { term, phone: true }
  } catch (error) {
    return { reason: error instanceof Error ? error.message : '폰 모델을 쓰지 못했어요.' }
  }
}

const MAC_WAIT_MS = 3_000

/** 맥이 곧바로 대답하는지. 꺼진 맥은 연결 실패까지 오래 걸려 짧게 끊는다. */
function macAnswers(): Promise<boolean> {
  return Promise.race([
    api.health().then(
      () => true,
      () => false,
    ),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), MAC_WAIT_MS)),
  ])
}

/** 복습 카드의 뜻을 쉽게 다시. 맥이 있으면 '쉬운 정리', 없으면 폰 모델. */
export async function explainEasier(
  term: string,
  meaning: string,
): Promise<{ text: string; phone: boolean }> {
  if (await macAnswers()) {
    const tidy = await api.tidy(meaning)
    return { text: [tidy.gist, ...tidy.points].join(' '), phone: false }
  }
  const answer = await askPhone(easyPrompt(term, meaning), (raw) => parseAnswer(raw, 'term'))
  return { text: answer.short_def, phone: true }
}

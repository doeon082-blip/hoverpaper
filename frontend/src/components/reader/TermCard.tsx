/** 용어 설명 카드: 한 줄 뜻 → (더 보기) 비유 → 이 논문에서의 뜻과 근거. */

import { useState } from 'react'

import { SpeakButton } from '@/components/SpeakButton'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { STATE_LABEL } from '@/lib/labels'
import type { KnowState, Term } from '@/lib/types'

export interface TermActions {
  onState: (term: Term, state: KnowState) => void
  /** 보내지 못했으면 false. */
  onReport: (term: Term) => void | Promise<boolean>
  /** '그림 2', '식 (3)'처럼 설명이 가리키는 것을 원본에서 보기. */
  onShowSource?: (label: string) => void
  /** 근거 문장이 본문 어디인지 보여 주기. */
  onShowEvidence?: (quote: string) => void
}

const REFERENCE = /(Figure|Fig\.|Table|Equation|Eq\.|그림|표|식)\s*\(?\d+\)?/g

function sourceLabels(term: Term): string[] {
  const text = `${term.evidence} ${term.in_paper}`
  return [...new Set(text.match(REFERENCE) ?? [])].slice(0, 3)
}

export function TermCard({
  term,
  state,
  actions,
  onClose,
  phone = false,
}: {
  term: Term
  state: KnowState | undefined
  actions: TermActions
  onClose?: () => void
  /** 폰 모델이 만든 임시 설명. 맥 해설이 오면 그것으로 바뀐다. */
  phone?: boolean
}) {
  // 폰 답은 짧아 처음부터 다 편다.
  const [opened, setOpened] = useState(false)
  const more = opened || phone
  // 여러 번 눌러 같은 신고가 쌓이지 않게.
  const [reported, setReported] = useState<readonly string[]>([])
  const report = async () => {
    setReported((list) => [...list, term.term])
    if ((await actions.onReport(term)) === false) {
      setReported((list) => list.filter((name) => name !== term.term))
    }
  }
  return (
    <div className="space-y-2 text-sm leading-relaxed">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold">{term.term}</h3>
        <SpeakButton text={term.term} label={`'${term.term}' 발음 듣기`} />
        <Badge variant="secondary">{term.kind === 'english' ? '영어 단어' : '전문 용어'}</Badge>
        {phone ? (
          <Badge variant="outline">폰 모델</Badge>
        ) : (
          !term.evidence_ok && <Badge variant="outline">근거 확인 안 됨</Badge>
        )}
        {onClose && (
          <Button variant="ghost" size="sm" className="ml-auto" onClick={onClose}>
            닫기
          </Button>
        )}
      </div>
      {term.pronunciation && <p className="text-muted-foreground">{term.pronunciation}</p>}
      <p>{term.short_def}</p>
      {!more && (term.analogy || term.in_paper || term.evidence) && (
        <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setOpened(true)}>
          더 보기
        </Button>
      )}
      {more && (
        <div className="space-y-2">
          {term.analogy && <p>비유: {term.analogy}</p>}
          {term.in_paper && <p>이 논문에서: {term.in_paper}</p>}
          {term.evidence && (
            <blockquote className="rounded-md bg-muted p-2 font-serif text-muted-foreground">
              {term.evidence}
            </blockquote>
          )}
          {term.evidence && term.evidence_ok && actions.onShowEvidence && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => actions.onShowEvidence?.(term.evidence)}
            >
              본문에서 찾기
            </Button>
          )}
          <p className="text-xs text-muted-foreground">
            AI가 만든 설명이라 틀릴 수 있어요. 근거 문장과 비교해 보세요.
          </p>
          {term.example && (
            <p className="font-serif">
              예문: {term.example}
              <SpeakButton text={term.example} label="예문 듣기" />
            </p>
          )}
          {actions.onShowSource &&
            sourceLabels(term).map((label) => (
              <Button
                key={label}
                variant="outline"
                size="sm"
                onClick={() => actions.onShowSource?.(label)}
              >
                {label} 보기
              </Button>
            ))}
        </div>
      )}
      <div className="flex gap-1.5 pt-1" role="group" aria-label="이해 상태">
        {(['known', 'fuzzy', 'unknown'] as const).map((value) => (
          <Button
            key={value}
            variant={state === value ? 'default' : 'outline'}
            aria-pressed={state === value}
            className="h-11 flex-1"
            onClick={() => actions.onState(term, value)}
          >
            {STATE_LABEL[value]}
          </Button>
        ))}
      </div>
      {!phone && (
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          disabled={reported.includes(term.term)}
          onClick={() => void report()}
        >
          {reported.includes(term.term) ? '신고했어요' : '이 설명 틀렸어'}
        </Button>
      )}
    </div>
  )
}

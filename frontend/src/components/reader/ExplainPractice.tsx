/** 설명 연습: '왜?'를 먼저 묻고, 내 말로 쓴(말한) 설명을 원문과 비교한다. */

import { useEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/messages'
import { canDictate, dictate } from '@/lib/speech'
import type { ExplainResult } from '@/lib/types'

const MIN_LENGTH = 10
const KIND_LABEL = { good: '✓ 잘 짚었어요', missing: '△ 빠졌어요', wrong: '✗ 원문과 달라요' }

export function ExplainPractice({
  paperId,
  idx,
  onShowEvidence,
}: {
  paperId: string
  idx: number
  onShowEvidence: (quote: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [answer, setAnswer] = useState('')
  const [result, setResult] = useState<ExplainResult | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const stop = useRef<() => void>(() => {})
  useEffect(() => () => stop.current(), [])

  if (!open) {
    return (
      <Button size="sm" variant="outline" className="mt-2" onClick={() => setOpen(true)}>
        내 말로 설명 연습
      </Button>
    )
  }

  const toggleVoice = () => {
    if (listening) {
      stop.current()
      return
    }
    setListening(true)
    stop.current = dictate(
      (text) => setAnswer((before) => (before ? `${before} ${text}` : text)),
      () => setListening(false),
    )
  }

  const send = async () => {
    stop.current()
    setBusy(true)
    setMessage('원문과 비교하는 중이에요…')
    try {
      const found = await api.explain(paperId, idx, answer.trim())
      setResult(found)
      setMessage(found.feedback.length ? '' : '모델이 짚을 것을 찾지 못했어요.')
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="설명 연습" className="mt-2 space-y-2 rounded-lg border p-3 text-sm">
      <h4 className="font-medium">설명 연습</h4>
      <p>이 섹션의 방법은 왜 이렇게 했을까요? 친구에게 말하듯 설명해 보세요.</p>
      <Textarea
        aria-label="내 설명"
        rows={4}
        value={answer}
        onChange={(event) => setAnswer(event.target.value)}
      />
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" disabled={busy || answer.trim().length < MIN_LENGTH} onClick={() => void send()}>
          피드백 받기
        </Button>
        {canDictate() && (
          <Button size="sm" variant="outline" aria-pressed={listening} onClick={toggleVoice}>
            {listening ? '말하기 멈추기' : '말로 하기'}
          </Button>
        )}
      </div>
      {canDictate() && (
        <p className="text-xs text-muted-foreground">
          말로 하기는 브라우저의 음성 인식이라 소리가 브라우저 회사 서버로 갈 수 있어요.
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {result && (
        <ul aria-label="피드백" className="space-y-2">
          {result.feedback.map((item, i) => (
            <li key={i} className="rounded-md border p-2">
              <p className="font-medium">{KIND_LABEL[item.kind]}</p>
              <p>{item.text}</p>
              {item.evidence_ok ? (
                <>
                  <blockquote className="border-l-2 pl-2 text-muted-foreground">
                    {item.evidence}
                  </blockquote>
                  <Button size="sm" variant="ghost" onClick={() => onShowEvidence(item.evidence)}>
                    본문에서 찾기
                  </Button>
                </>
              ) : (
                <p className="text-destructive">
                  근거를 본문에서 확인하지 못했어요. 이 말은 믿지 말고 원문을 보세요.
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

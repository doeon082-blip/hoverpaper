/** 글 하나를 옮겨 보여 준다. 누르기 전에는 아무것도 보내지 않는다. */

import { useEffect, useRef, useState } from 'react'

import { SpeakButton } from '@/components/SpeakButton'
import { Button } from '@/components/ui/button'
import { errorMessage } from '@/lib/messages'
import { MAX_TRANSLATE, NoTranslator, strangeNumbers, targetFor, translateText } from '@/lib/translate'

export function NumberWarning({ source, result }: { source: string; result: string }) {
  const strange = strangeNumbers(source, result)
  if (strange.length === 0) return null
  return (
    <p className="text-sm font-medium text-destructive">
      ⚠ 원문에 그대로 없는 숫자가 있어요: {strange.slice(0, 5).join(', ')}. 원문을 확인하세요.
    </p>
  )
}

export function Translation({ text }: { text: string }) {
  const [result, setResult] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const running = useRef<AbortController | null>(null)
  useEffect(() => () => running.current?.abort(), [])
  const target = targetFor(text)

  const start = async () => {
    const controller = new AbortController()
    running.current = controller
    setBusy(true)
    setResult('')
    setStatus('번역하는 중…')
    try {
      await translateText(
        text,
        target,
        (translated, done, total) => {
          setResult(translated)
          setStatus(done < total ? `번역하는 중… ${done}/${total}` : '')
        },
        controller.signal,
      )
      if (text.length > MAX_TRANSLATE) setStatus('글이 길어 앞부분만 옮겼어요.')
    } catch (error) {
      setStatus(
        error instanceof NoTranslator
          ? '이 브라우저에는 번역기가 없어요. 최신 크롬(컴퓨터)이나 설치판에서 해 주세요.'
          : errorMessage(error),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2">
      <Button size="sm" variant="outline" disabled={busy || !text.trim()} onClick={() => void start()}>
        {target === 'ko' ? '한국어로 번역' : '영어로 번역'}
      </Button>
      {status && (
        <p role="status" className="text-sm text-muted-foreground">
          {status}
        </p>
      )}
      {result && (
        <div className="hp-sheet rounded-lg border bg-card p-4">
          <p className="leading-relaxed break-words whitespace-pre-wrap" lang={target}>
            {result}
          </p>
          <NumberWarning source={text} result={result} />
          <SpeakButton text={result} label="번역 듣기" caption="듣기" />
          <p className="text-xs text-muted-foreground">기계 번역이에요. 중요한 내용은 원문을 확인하세요.</p>
        </div>
      )}
    </div>
  )
}

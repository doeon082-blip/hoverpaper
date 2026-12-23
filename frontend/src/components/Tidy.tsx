/** 쉬운 정리: 맥의 모델이 다시 쓴 글. 원문에서 뽑은 문장과 헷갈리지 않게 표시한다. */

import { useState } from 'react'

import { NumberWarning } from '@/components/Translation'
import { SpeakButton } from '@/components/SpeakButton'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/messages'
import { DEMO } from '@/lib/platform'
import { head } from '@/lib/text'

const MAX = 8000
type Result = Awaited<ReturnType<typeof api.tidy>>

export function Tidy({ text }: { text: string }) {
  const [result, setResult] = useState<Result | null>(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  if (DEMO) {
    return (
      <p className="hp-screen text-sm text-muted-foreground">
        AI가 쉬운 말로 다시 정리해 주는 기능은 설치판(맥의 모델)에서 돼요.
      </p>
    )
  }

  const start = async () => {
    setBusy(true)
    setStatus('정리하는 중… 10초쯤 걸려요.')
    try {
      setResult(await api.tidy(head(text, MAX)))
      setStatus(text.length > MAX ? '글이 길어 앞부분만 정리했어요.' : '')
    } catch (error) {
      setStatus(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }
  const all = result ? [result.gist, ...result.points, ...result.todos].join('\n') : ''

  return (
    <div className="space-y-2">
      <Button size="sm" disabled={busy || !text.trim()} onClick={() => void start()}>
        쉬운 말로 정리
      </Button>
      {status && (
        <p role="status" className="text-sm text-muted-foreground">
          {status}
        </p>
      )}
      {result && (
        <section aria-label="쉬운 정리" className="hp-sheet space-y-2 rounded-lg border bg-card p-4">
          <p className="text-lg font-semibold">{result.gist}</p>
          <ul className="list-disc space-y-1 pl-5">
            {result.points.map((point, i) => (
              <li key={i}>{point}</li>
            ))}
          </ul>
          {result.todos.length > 0 && (
            <>
              <h4 className="font-semibold">할 일</h4>
              <ul className="space-y-1">
                {result.todos.map((todo, i) => (
                  <li key={i}>
                    <label className="flex gap-2">
                      <input type="checkbox" className="mt-1.5" />
                      {todo}
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
          <NumberWarning source={text} result={all} />
          <SpeakButton text={all} label="정리 듣기" caption="듣기" />
          <p className="text-xs text-muted-foreground">AI가 다시 쓴 글이라 틀릴 수 있어요.</p>
        </section>
      )}
    </div>
  )
}

/** 굿노트 등에서 필기해 내보낸 PDF의 하이라이트·펜을 내 표시로 옮긴다. */

import { useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/messages'
import { syncNow } from '@/sync/engine'

function outcome(found: number, imported: number): string {
  if (found === 0) return '주석을 찾지 못했어요. 필기를 페이지에 합쳐 내보낸 PDF는 읽을 수 없어요.'
  return imported === 0 ? '이미 모두 가져온 표시예요.' : `표시 ${imported}개를 가져왔어요.`
}

export function ImportMarks({ paperId }: { paperId: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const bring = async (file: File) => {
    setBusy(true)
    setMessage('주석을 읽는 중…')
    try {
      const { found, imported } = await api.importMarks(paperId, file)
      await syncNow() // 옮긴 표시를 이 기기로 받는다.
      setMessage(outcome(found, imported))
    } catch (error) {
      setMessage(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-1 text-sm">
      <Button variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
        다른 앱 필기 가져오기
      </Button>
      <input
        ref={input}
        type="file"
        hidden
        accept="application/pdf,.pdf"
        aria-label="필기한 PDF 고르기"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = '' // 같은 파일을 다시 고를 수 있게.
          if (file) void bring(file)
        }}
      />
      {message && <p role="status">{message}</p>}
    </div>
  )
}

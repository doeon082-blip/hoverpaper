/** 참고문헌 [n] 미리보기. 글은 논문 안의 것이라 바로, 초록은 누를 때만 밖에서 찾는다. */

import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/messages'
import type { ReferenceSummary } from '@/lib/types'

export function ReferenceDialog({
  paperId,
  n,
  text,
  onClose,
}: {
  paperId: string
  n: number
  text: string
  onClose: () => void
}) {
  const [summary, setSummary] = useState<ReferenceSummary | null>(null)
  const [message, setMessage] = useState('')

  const look = async () => {
    setMessage('찾는 중…')
    try {
      const found = await api.referenceSummary(paperId, n)
      setSummary(found)
      setMessage(found.note ?? '')
    } catch (error) {
      setMessage(errorMessage(error))
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[80vh] overflow-y-auto">
        <DialogTitle>참고문헌 [{n}]</DialogTitle>
        <DialogDescription>{text}</DialogDescription>
        {summary?.abstract ? (
          <div className="space-y-1 text-sm">
            {/* 제목으로 찾은 것이라 다른 논문일 수 있어 찾은 제목을 같이 보여 준다. */}
            <p className="font-medium">{summary.title}</p>
            <p>{summary.abstract}</p>
            <p className="text-muted-foreground">Semantic Scholar에서 제목으로 찾은 초록이에요.</p>
          </div>
        ) : (
          <Button
            variant="outline"
            disabled={message === '찾는 중…'}
            onClick={() => void look()}
          >
            요약 보기
          </Button>
        )}
        {message && <p role="status">{message}</p>}
      </DialogContent>
    </Dialog>
  )
}

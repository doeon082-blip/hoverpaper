/** 논문 추가: arXiv 링크 또는 PDF·사진 파일(스캔본은 서버가 글자를 인식한다). */

import { useState, type DragEvent } from 'react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { api } from '@/lib/api'
import { looksLikeArxiv, MAX_PDF_BYTES } from '@/lib/arxiv'
import { errorMessage, MESSAGES } from '@/lib/messages'
import type { Paper } from '@/lib/types'

// 최종 판단은 서버가 첫 바이트로 한다. 여기서는 분명히 다른 파일만 거른다.
const UPLOADABLE = /\.(pdf|png|jpe?g|webp)$/i
const UPLOADABLE_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp']

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  onAdded: (paper: Paper) => void
}

export default function AddPaperDialog({ open, onOpenChange, onAdded }: Props) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const submit = async (label: string, task: () => Promise<Paper>) => {
    setError(null)
    setBusy(label)
    try {
      onAdded(await task())
      setUrl('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(null)
    }
  }

  const addArxiv = () => {
    if (!looksLikeArxiv(url)) {
      setError(MESSAGES.BAD_URL)
      return
    }
    void submit('가져와서 섹션 나누는 중…', () => api.addArxiv(url.trim()))
  }

  const addFile = (file: File | undefined) => {
    // 올리는 동안 끌어다 놓은 것은 받지 않는다(두 번 올리지 않게).
    if (!file || busy) return
    if (!UPLOADABLE.test(file.name) && !UPLOADABLE_TYPES.includes(file.type)) {
      setError(MESSAGES.NOT_UPLOADABLE)
    } else if (file.size > MAX_PDF_BYTES) {
      setError(MESSAGES.TOO_LARGE)
    } else {
      void submit('올려서 섹션 나누는 중…', () => api.uploadPdf(file))
    }
  }

  const drop = (event: DragEvent) => {
    event.preventDefault()
    addFile(event.dataTransfer.files[0])
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>논문 추가</DialogTitle>
        <DialogDescription>arXiv 주소를 붙여 넣거나 PDF·사진 파일을 올려요.</DialogDescription>
        <Tabs defaultValue="arxiv" onValueChange={() => setError(null)}>
          <TabsList className="w-full">
            <TabsTrigger value="arxiv">arXiv 링크</TabsTrigger>
            <TabsTrigger value="pdf">PDF 파일</TabsTrigger>
          </TabsList>
          <TabsContent value="arxiv">
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault()
                addArxiv()
              }}
            >
              <Input
                aria-label="arXiv 주소"
                placeholder="https://arxiv.org/abs/2106.09685"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                aria-invalid={Boolean(error)}
              />
              <Button type="submit" disabled={Boolean(busy) || !url.trim()}>
                가져오기
              </Button>
            </form>
          </TabsContent>
          <TabsContent value="pdf">
            <label
              className="flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-4 text-center"
              onDragOver={(event) => event.preventDefault()}
              onDrop={drop}
            >
              <span>PDF나 사진을 여기로 끌어다 놓거나 눌러서 고르기 (30MB까지)</span>
              <span className="text-xs text-muted-foreground">
                스캔본과 사진은 글자를 인식해서 읽어요. 틀린 글자가 있을 수 있어요.
              </span>
              <input
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp,.pdf,.png,.jpg,.jpeg,.webp"
                aria-label="PDF 파일 고르기"
                className="max-w-full text-sm"
                disabled={Boolean(busy)}
                onChange={(event) => {
                  addFile(event.target.files?.[0])
                  event.target.value = '' // 실패한 뒤 같은 파일을 다시 골라도 올라가게.
                }}
              />
            </label>
          </TabsContent>
        </Tabs>
        {busy && <p role="status">{busy}</p>}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  )
}

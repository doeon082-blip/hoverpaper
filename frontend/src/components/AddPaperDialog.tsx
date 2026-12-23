/** 논문 추가: arXiv 링크 또는 PDF 파일. */

import { useState, type DragEvent } from 'react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { api } from '@/lib/api'
import { looksLikeArxiv, MAX_PDF_BYTES } from '@/lib/arxiv'
import { errorMessage, MESSAGES } from '@/lib/messages'
import type { Paper } from '@/lib/types'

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
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setError(MESSAGES.NOT_PDF)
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
        <DialogDescription>arXiv 주소를 붙여 넣거나 PDF 파일을 올려요.</DialogDescription>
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
              <span>PDF를 여기로 끌어다 놓거나 눌러서 고르기 (30MB까지)</span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                aria-label="PDF 파일 고르기"
                className="max-w-full text-sm"
                disabled={Boolean(busy)}
                onChange={(event) => addFile(event.target.files?.[0])}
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

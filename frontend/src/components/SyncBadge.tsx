/** 동기화됨 / 보낼 것 N개 / 연결 안 됨. 누르면 자세한 내용. */

import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { useSyncStatus, type SyncStatus } from '@/sync/status'

export function syncLabel(status: SyncStatus): string {
  if (status.state === 'offline') {
    return status.pendingAnalyses > 0
      ? `맥 연결 안 됨 · 분석 대기 ${status.pendingAnalyses}개`
      : '맥 연결 안 됨'
  }
  if (status.state === 'unauthorized') return '기기 연결 필요'
  if (status.pendingAnalyses > 0) return `분석 대기 ${status.pendingAnalyses}개`
  if (status.pendingChanges > 0) return `보낼 것 ${status.pendingChanges}개`
  if (status.state === 'syncing') return '동기화 중'
  return status.state === 'synced' ? '동기화됨' : '연결 확인 중'
}

export function SyncBadge() {
  const status = useSyncStatus()
  const [open, setOpen] = useState(false)
  return (
    <div className="relative">
      <Button
        variant={status.state === 'offline' ? 'destructive' : 'ghost'}
        size="sm"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {syncLabel(status)}
      </Button>
      {open && (
        <div
          role="status"
          className="absolute right-0 z-20 mt-1 w-56 rounded-lg border bg-popover p-3 text-sm shadow-md"
        >
          <p>보낼 변경: {status.pendingChanges}개</p>
          <p>분석 대기: {status.pendingAnalyses}개</p>
          <p className="text-muted-foreground">
            마지막 동기화:{' '}
            {status.lastSyncAt ? new Date(status.lastSyncAt).toLocaleTimeString('ko-KR') : '아직 없음'}
          </p>
        </div>
      )}
    </div>
  )
}

/** 동기화됨 / 보낼 것 N개 / 연결 안 됨. 누르면 자세한 내용. */

import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { pendingSummary, syncLabel, useSyncStatus } from '@/sync/status'

export function SyncBadge({ cloud = false }: { cloud?: boolean }) {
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
        {syncLabel(status, cloud)}
      </Button>
      {open && (
        <div
          role="status"
          className="absolute right-0 z-20 mt-1 w-56 rounded-lg border bg-popover p-3 text-sm shadow-md"
        >
          <p>보낼 변경: {status.pendingChanges}개</p>
          {pendingSummary(status) && (
            <p className="text-muted-foreground">{pendingSummary(status)}</p>
          )}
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

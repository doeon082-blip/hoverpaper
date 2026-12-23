/** 화면 위쪽에 보여 줄 동기화 상태. 첫 화면이 가벼워야 해서 Dexie를 import하지 않는다. */

import { useSyncExternalStore } from 'react'

export interface SyncStatus {
  state: 'idle' | 'syncing' | 'synced' | 'offline' | 'unauthorized'
  lastSyncAt: string | null
  pendingChanges: number
  pendingAnalyses: number
}

const INITIAL: SyncStatus = {
  state: 'idle',
  lastSyncAt: null,
  pendingChanges: 0,
  pendingAnalyses: 0,
}

let status: SyncStatus = INITIAL
const listeners = new Set<() => void>()

export function setStatus(patch: Partial<SyncStatus>): void {
  status = { ...status, ...patch }
  listeners.forEach((listener) => listener())
}

export function resetStatus(): void {
  setStatus(INITIAL)
}

export function getStatus(): SyncStatus {
  return status
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, getStatus)
}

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

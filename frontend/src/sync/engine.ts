/** 보내기(push)·받기(pull)와 대기 중인 분석 요청. 30초마다, 앞으로 올 때, 쓰기 2초 뒤에 돈다. */

import { api, ApiError, authHeaders, serverUrl } from '@/lib/api'
import { isLocalId } from '@/lib/id'
import type { SyncRow, SyncTable } from '@/lib/types'

import { analysisKey, db, rowKey } from './db'
import { getClock, onLocalWrite, wins } from './outbox'
import { setStatus } from './status'
import { flushUploads } from './uploads'

const BATCH = 500
const INTERVAL_MS = 30_000
const AFTER_WRITE_MS = 2_000
const TIMEOUT_MS = 5_000

interface PushBody {
  applied: number
  rejected: { table: string; id: string; reason: string }[]
}

interface PullBody {
  changes: { table: SyncTable; row: SyncRow }[]
  next: number
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const headers = authHeaders()
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const response = await fetch(`${serverUrl()}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!response.ok) throw new ApiError(response.status, 'SYNC', '')
  return (await response.json()) as T
}

async function push(): Promise<void> {
  for (;;) {
    // 아직 못 올린 논문의 변경은 서버가 모르는 번호라 남겨 둔다(보내면 거절되고 사라진다).
    const batch = await db.outbox
      .orderBy('seq')
      // 방금 남겨 아직 되돌릴 수 있는 것도 남겨 둔다.
      .filter((e) => !isLocalId(e.row.paper_id) && (e.notBefore ?? 0) <= Date.now())
      .limit(BATCH)
      .toArray()
    if (batch.length === 0) return
    const result = await call<PushBody>('/sync/push', {
      device_id: getClock().deviceId,
      changes: batch.map((e) => ({ table: e.table, row: e.row })),
    })
    if (result.rejected.length > 0) console.warn('서버가 거절한 변경', result.rejected)
    // 보낸 것만 지운다. 그 사이에 같은 행을 또 고쳤으면 새 번호라 남는다.
    await db.outbox.bulkDelete(batch.map((e) => e.seq as number))
  }
}

async function pull(): Promise<void> {
  let since = Number((await db.meta.get('since'))?.value ?? 0)
  for (;;) {
    const body = await call<PullBody>(`/sync/pull?since=${since}`)
    await db.transaction('rw', db.rows, db.meta, async () => {
      for (const { table, row } of body.changes) {
        getClock().receive(row.updated_at)
        const key = rowKey(table, row)
        const existing = (await db.rows.get([table, key]))?.row
        // 아직 안 보낸 내 변경이 이기면 그대로 둔다.
        if (table !== 'review_log' && !wins(table, row, existing)) continue
        await db.rows.put({ table, key, paper_id: String(row.paper_id ?? ''), row })
      }
      await db.meta.put({ key: 'since', value: body.next })
    })
    if (body.next === since) return
    since = body.next
  }
}

export async function refreshCounts(): Promise<void> {
  // 거절당했거나 목록에서 뺀 이 기기 PDF의 기록은 보낼 수 없으니 세지 않는다.
  const waiting = new Set(await db.uploads.toCollection().primaryKeys())
  const sendable = (paperId: unknown) => !isLocalId(paperId) || waiting.has(String(paperId))
  const entries = (await db.outbox.toArray()).filter((e) => sendable(e.row.paper_id))
  const pendingByTable: Partial<Record<SyncTable, number>> = {}
  for (const { table } of entries) pendingByTable[table] = (pendingByTable[table] ?? 0) + 1
  setStatus({
    pendingChanges: entries.length,
    pendingByTable,
    pendingAnalyses: (await db.pending.toArray()).filter((p) => sendable(p.paper_id)).length,
  })
}

let flushing = false

/** 맥이 꺼져 있을 때 쌓인 분석 요청을 보낸다. 분석은 오래 걸려서 동기화와 따로 돈다. */
export async function flushAnalyses(): Promise<void> {
  if (flushing) return
  flushing = true
  try {
    for (const item of await db.pending.toArray()) {
      if (isLocalId(item.paper_id)) continue // 올린 뒤에 번호가 바뀌면 보낸다.
      try {
        const analysis = await api.analyze(item.paper_id, item.idx, item.level)
        const key = analysisKey(item.paper_id, item.idx, item.level)
        await db.analyses.put({ key, analysis })
        await db.pending.delete(item.key)
      } catch (error) {
        // 없는 논문(404)은 다시 해도 안 되니 버린다. 나머지는 다음 기회에.
        if (error instanceof ApiError && error.status === 404) await db.pending.delete(item.key)
        else break
      }
      await refreshCounts()
    }
  } finally {
    flushing = false
    await refreshCounts()
  }
}

let running: Promise<void> | null = null
let again = false

/** 한 번 동기화. 이미 도는 중이면 끝난 뒤 한 번 더. */
export function syncNow(): Promise<void> {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    do {
      again = false
      try {
        setStatus({ state: 'syncing' })
        await push()
        await pull()
        setStatus({ state: 'synced', lastSyncAt: new Date().toISOString() })
        // 올리기(섹션 나누기)는 오래 걸려 동기화를 붙잡지 않는다.
        void flushUploads().then(async (moved) => {
          if (moved) await syncNow()
          await flushAnalyses()
        })
      } catch (error) {
        const status = error instanceof ApiError ? error.status : 0
        setStatus({ state: status === 401 || status === 403 ? 'unauthorized' : 'offline' })
      }
      await refreshCounts()
    } while (again)
  })().finally(() => {
    running = null
  })
  return running
}

/** 앱이 켜져 있는 동안의 예약. 반환 함수로 멈춘다. */
export function startSync(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const soon = () => {
    void refreshCounts()
    clearTimeout(timer)
    timer = setTimeout(() => void syncNow(), AFTER_WRITE_MS)
  }
  const visible = () => {
    if (document.visibilityState === 'visible') void syncNow()
  }
  const online = () => void syncNow()
  const offline = () => setStatus({ state: 'offline' })
  const unsubscribe = onLocalWrite(soon)
  const interval = setInterval(() => void syncNow(), INTERVAL_MS)
  document.addEventListener('visibilitychange', visible)
  window.addEventListener('online', online)
  window.addEventListener('offline', offline)
  void syncNow()
  return () => {
    unsubscribe()
    clearInterval(interval)
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', visible)
    window.removeEventListener('online', online)
    window.removeEventListener('offline', offline)
  }
}

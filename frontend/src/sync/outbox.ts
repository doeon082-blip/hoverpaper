/** 로컬 쓰기: 화면에 바로 반영하고 보낼 목록에 쌓는다. 충돌 규칙도 여기. */

import { deviceId } from '@/lib/device'
import { uuidv7 } from '@/lib/id'
import type { SyncRow, SyncTable } from '@/lib/types'

import { Clock } from './clock'
import { db, rowKey } from './db'

/** 되돌릴 수 있게 맥에 보내지 않고 두는 시간. */
export const UNDO_MS = 5000

let clock: Clock | null = null
const writeListeners = new Set<() => void>()

export function getClock(): Clock {
  clock ??= new Clock(deviceId())
  return clock
}

/** 쓰기 뒤에 동기화를 예약하려고 엔진이 등록한다. */
export function onLocalWrite(listener: () => void): () => void {
  writeListeners.add(listener)
  return () => writeListeners.delete(listener)
}

/** 서버(backend/app/sync/service.py의 _wins)와 같아야 한다. */
export function wins(table: SyncTable, incoming: SyncRow, existing: SyncRow | undefined): boolean {
  if (!existing) return true
  if (table === 'review_log') return false
  if (table === 'user_term_states' && !existing.deleted_at) {
    // 버튼으로 직접 고른 상태는 펜 밑줄의 자동 '헷갈려'보다 우선.
    if (existing.source === 'button' && incoming.source === 'pen') return false
    if (existing.source === 'pen' && incoming.source === 'button') return true
  }
  return incoming.updated_at > existing.updated_at
}

export interface Change {
  table: SyncTable
  before: SyncRow | undefined
  after: SyncRow | undefined
}

/**
 * 행 하나를 만들거나 고친다. 충돌 규칙에 지는 쓰기(펜이 버튼을 덮는 것)는 하지 않는다.
 * 돌려주는 값(바뀌기 전 행, 새 행)은 되돌리기에 쓴다.
 */
export async function write(
  table: SyncTable,
  values: Record<string, unknown>,
  options: { deleted?: boolean; holdMs?: number } = {},
): Promise<Change> {
  const result = await db.transaction('rw', db.rows, db.outbox, db.meta, async () => {
    const seen = await db.meta.get('clock')
    if (typeof seen?.value === 'string') getClock().receive(seen.value)
    const key = rowKey(table, values)
    const before = (await db.rows.get([table, key]))?.row
    // 지운 것은 다시 지우지 않는다. 지우개를 문지르면 같은 획에 여러 번 닿는다.
    if (options.deleted && before?.deleted_at) return { table, before, after: undefined }
    if (before) getClock().receive(before.updated_at)
    const stamp = getClock().now()
    const row: SyncRow = {
      ...before,
      ...values,
      id: before?.id ?? (values.id as string | undefined) ?? uuidv7(),
      updated_at: stamp,
      device_id: getClock().deviceId,
      deleted_at: options.deleted ? stamp : null,
    }
    if (!wins(table, row, before)) return { table, before, after: undefined }
    const storedKey = rowKey(table, row)
    await db.rows.put({ table, key: storedKey, paper_id: String(row.paper_id ?? ''), row })
    // 같은 행의 아직 안 보낸 변경은 최신 것 하나만 남긴다. review_log는 행마다 id가 달라 안전.
    await db.outbox.where('[table+key]').equals([table, storedKey]).delete()
    const notBefore = options.holdMs ? Date.now() + options.holdMs : undefined
    await db.outbox.add({ table, key: storedKey, row, notBefore })
    await db.meta.put({ key: 'clock', value: stamp })
    return { table, before, after: row }
  })
  writeListeners.forEach((listener) => listener())
  return result
}

/**
 * 아직 안 보낸 새 행을 없던 것으로 한다. 복습 기록은 추가만 해서 보낸 뒤에는 못 지운다.
 * 이미 보낼 때가 지났으면 아무것도 안 하고 false.
 */
export async function retract({ table, after }: Change): Promise<boolean> {
  if (!after) return false
  const done = await db.transaction('rw', db.rows, db.outbox, async () => {
    const key = rowKey(table, after)
    const held = await db.outbox.where('[table+key]').equals([table, key]).first()
    if (!held?.notBefore || held.notBefore <= Date.now()) return false
    await db.outbox.delete(held.seq as number)
    await db.rows.delete([table, key])
    return true
  })
  if (done) writeListeners.forEach((listener) => listener())
  return done
}

/** write 결과를 되돌린다. 되돌리기는 사용자가 직접 고른 것이라 'button'으로 쓴다. */
export async function undo({ table, before, after }: Change): Promise<Change> {
  if (!after) return { table, before, after }
  const source = table === 'user_term_states' ? { source: 'button' } : {}
  if (!before || before.deleted_at) {
    return write(table, { ...after, ...source }, { deleted: true })
  }
  return write(table, { ...before, ...source })
}

export async function liveRows(table: SyncTable, paperId?: string): Promise<SyncRow[]> {
  const query =
    paperId === undefined
      ? db.rows.where('table').equals(table)
      : db.rows.where('[table+paper_id]').equals([table, paperId])
  const found = await query.toArray()
  return found.map((r) => r.row).filter((r) => !r.deleted_at)
}

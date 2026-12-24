import { beforeEach, describe, expect, it } from 'vitest'

import { analysisKey, db } from '@/sync/db'
import { flushAnalyses, syncNow } from '@/sync/engine'
import { liveRows, retract, undo, wins, write } from '@/sync/outbox'
import { getStatus } from '@/sync/status'
import type { SyncRow } from '@/lib/types'

import { analysis, fakeServer, json, resetLocal } from './fakeServer'

beforeEach(resetLocal)

const state = { term: 'adapter', kind: 'term' }
const row = (extra: Partial<SyncRow>): SyncRow => ({
  id: 'x',
  updated_at: '1800000000000-0000-a',
  device_id: 'a',
  deleted_at: null,
  ...extra,
})

describe('보낼 목록', () => {
  it('같은 행의 변경은 마지막 것 하나만 남고, 시각은 계속 커진다', async () => {
    const first = await write('user_term_states', { ...state, state: 'fuzzy', source: 'button' })
    const second = await write('user_term_states', { ...state, state: 'known', source: 'button' })
    expect(second.after!.id).toBe(first.after!.id)
    expect(second.after!.updated_at > first.after!.updated_at).toBe(true)
    const queued = await db.outbox.toArray()
    expect(queued).toHaveLength(1)
    expect(queued[0].row.state).toBe('known')
  })

  it('펜은 버튼으로 고른 상태를 덮지 않는다', async () => {
    await write('user_term_states', { ...state, state: 'known', source: 'button' })
    const pen = await write('user_term_states', { ...state, state: 'fuzzy', source: 'pen' })
    expect(pen.after).toBeUndefined()
    expect((await liveRows('user_term_states'))[0].state).toBe('known')
  })

  it('되돌리기: 처음 만든 것은 지우고, 고친 것은 이전 값으로', async () => {
    const created = await write('user_term_states', { ...state, state: 'fuzzy', source: 'pen' })
    const changed = await write('user_term_states', { ...state, state: 'unknown', source: 'button' })
    await undo(changed)
    expect((await liveRows('user_term_states'))[0].state).toBe('fuzzy')
    await undo(created)
    expect(await liveRows('user_term_states')).toHaveLength(0)
  })

  it('이미 지운 것을 또 지워도 바뀌지 않고, 되돌리기 한 번에 살아난다', async () => {
    // 지우개를 문지르면 화면이 새로 그려지기 전에 같은 획에 여러 번 닿는다.
    const made = await write('annotations', { paper_id: 'p1', page: 0, kind: 'ink', geometry: [] })
    const first = await write('annotations', made.after!, { deleted: true })
    const again = await write('annotations', made.after!, { deleted: true })
    expect(again.after).toBeUndefined()
    await undo(first)
    expect(await liveRows('annotations', 'p1')).toHaveLength(1)
  })

  it('충돌 규칙은 서버와 같다', () => {
    const newer = row({ updated_at: '1800000000001-0000-b' })
    expect(wins('annotations', newer, row({}))).toBe(true)
    expect(wins('annotations', row({}), newer)).toBe(false)
    expect(wins('review_log', newer, row({}))).toBe(false)
    expect(wins('user_term_states', { ...newer, source: 'pen' }, row({ source: 'button' }))).toBe(false)
    expect(wins('user_term_states', row({ source: 'button' }), { ...newer, source: 'pen' })).toBe(true)
    // 지운 버튼 상태는 펜이 다시 살릴 수 있다.
    const deleted = row({ source: 'button', deleted_at: '1800000000000-0000-a' })
    expect(wins('user_term_states', { ...newer, source: 'pen' }, deleted)).toBe(true)
  })
})

describe('동기화', () => {
  it('보내고, 받은 것을 저장하고, 다음 번호를 기억한다', async () => {
    const remote = row({ id: 'r1', paper_id: 'p1', updated_at: '1900000000000-0000-mac' })
    const server = fakeServer({
      'GET /sync/pull': (_, url) =>
        url.searchParams.get('since') === '0'
          ? { changes: [{ table: 'annotations', row: remote }], next: 7 }
          : { changes: [], next: 7 },
    })
    await write('annotations', { paper_id: 'p1', page: 0, kind: 'note', geometry: {} })
    await syncNow()
    expect(await db.outbox.count()).toBe(0)
    expect(await liveRows('annotations', 'p1')).toHaveLength(2)
    expect((await db.meta.get('since'))?.value).toBe(7)
    expect(getStatus().state).toBe('synced')
    expect(getStatus().pendingChanges).toBe(0)
    const pushed = server.calls.find((c) => c.path === '/sync/push')!.body as { changes: unknown[] }
    expect(pushed.changes).toHaveLength(1)
    // 받은 시각보다 내 시계가 뒤로 가지 않는다.
    const next = await write('annotations', { id: 'r1', paper_id: 'p1' })
    expect(next.after!.updated_at > remote.updated_at).toBe(true)
  })

  it('연결이 안 되면 보낼 것이 남고 상태로 알린다', async () => {
    const server = fakeServer()
    server.offline = true
    await write('annotations', { paper_id: 'p1', page: 0, kind: 'note', geometry: {} })
    await syncNow()
    expect(getStatus().state).toBe('offline')
    expect(getStatus().pendingChanges).toBe(1)
    server.offline = false
    await syncNow()
    expect(getStatus().pendingChanges).toBe(0)
  })

  it('401이면 기기 연결이 필요하다고 알린다', async () => {
    fakeServer({ 'GET /sync/pull': () => json({ detail: { code: 'UNAUTHORIZED' } }, 401) })
    await syncNow()
    expect(getStatus().state).toBe('unauthorized')
  })

  it('대기 중인 분석을 보내 캐시에 담고, 없는 논문의 요청은 버린다', async () => {
    fakeServer({ 'POST /papers/p1/sections/0/analyze': () => analysis() })
    await db.pending.put({ key: analysisKey('gone', 0, 'normal'), paper_id: 'gone', idx: 0, level: 'normal' })
    await db.pending.put({ key: analysisKey('p1', 0, 'normal'), paper_id: 'p1', idx: 0, level: 'normal' })
    await flushAnalyses()
    expect(await db.pending.count()).toBe(0)
    expect((await db.analyses.get(analysisKey('p1', 0, 'normal')))?.analysis.model).toBe('fake-1')
    expect(getStatus().pendingAnalyses).toBe(0)
  })
})

describe('방금 남긴 복습 거두기', () => {
  const graded = { term: 'adapter', kind: 'term', grade: 'good' }

  it('보낼 때가 안 된 것은 안 보내고, 거두면 없던 일이 된다', async () => {
    const server = fakeServer()
    const change = await write('review_log', graded, { holdMs: 60_000 })
    await syncNow()
    expect(server.calls.filter((c) => c.path === '/sync/push')).toHaveLength(0)
    expect(await liveRows('review_log')).toHaveLength(1)

    expect(await retract(change)).toBe(true)
    expect(await liveRows('review_log')).toHaveLength(0)
    expect(await db.outbox.count()).toBe(0)
  })

  it('때가 지난 것은 보내고, 거둘 수 없다', async () => {
    const server = fakeServer()
    const change = await write('review_log', graded, { holdMs: 1 })
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(await retract(change)).toBe(false)
    await syncNow()
    expect(server.calls.filter((c) => c.path === '/sync/push')).toHaveLength(1)
    expect(await liveRows('review_log')).toHaveLength(1)
  })
})

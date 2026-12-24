import { beforeEach, describe, expect, it, vi } from 'vitest'

import { openIncoming } from '@/lib/incoming'
import { db, forgetPaper, localSummaries } from '@/sync/db'
import { flushAnalyses, refreshCounts, syncNow } from '@/sync/engine'
import { liveRows, write } from '@/sync/outbox'
import { getStatus } from '@/sync/status'
import { flushUploads } from '@/sync/uploads'

import { fakeServer, json, PAPER, resetLocal } from './fakeServer'

const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer
const PDF = bytes('%PDF-1.7 tiny')
const file = (name: string, data = PDF) => ({ kind: 'file', name, data }) as const

beforeEach(resetLocal)

describe('다른 앱에서 들어온 것', () => {
  it('PDF는 올리고 원본을 담아 둔 뒤 그 논문을 연다', async () => {
    const server = fakeServer({ 'POST /papers/upload': () => PAPER })
    expect(await openIncoming(file('content-uri-without-extension'))).toBe('p1')
    const sent = (server.calls[0].body as FormData).get('file') as File
    expect(sent.name).toBe('content-uri-without-extension.pdf')
    expect(await db.files.get('p1')).toBeDefined()
  })

  it('PDF가 아니거나 30MB를 넘으면 서버에 보내지 않는다', async () => {
    const server = fakeServer()
    await expect(openIncoming(file('a.pdf', bytes('hello')))).rejects.toThrow('PDF 파일이 아니에요')
    const big = new Uint8Array(30 * 1024 * 1024 + 1)
    big.set(new Uint8Array(PDF))
    await expect(openIncoming(file('b.pdf', big.buffer))).rejects.toThrow('30MB')
    expect(server.calls).toEqual([])
  })

  it('공유한 글에서 arXiv 링크만 뽑아 등록한다', async () => {
    const server = fakeServer({ 'POST /papers': () => PAPER })
    const text = '좋은 논문 https://arxiv.org/abs/2106.09685 읽어봐'
    expect(await openIncoming({ kind: 'text', text })).toBe('p1')
    expect(server.calls[0].body).toEqual({ url: 'https://arxiv.org/abs/2106.09685' })
    await expect(openIncoming({ kind: 'text', text: 'https://evil.example' })).rejects.toThrow(
      'arXiv',
    )
    expect(server.calls).toHaveLength(1)
  })

  it('맥이 꺼져 있으면 담아 두고 바로 읽고, 연결되면 표시까지 새 번호로 옮겨 보낸다', async () => {
    const moved = vi.fn()
    window.addEventListener('hp:uploaded', moved)
    const server = fakeServer({ 'POST /papers/upload': () => PAPER })
    server.offline = true
    const local = await openIncoming(file('offline.pdf'))
    expect(local).toMatch(/^local-/)
    expect((await db.papers.get(local))?.title).toBe('offline')
    expect(await db.files.get(local)).toBeDefined()
    await write('annotations', { paper_id: local, page: 0, kind: 'note', geometry: {} })
    await write('reading_progress', { paper_id: local, section_idx: 0, read_at: 'now' })
    await db.pending.put({ key: `${local}:0:normal`, paper_id: local, idx: 0, level: 'normal' })

    server.offline = false
    // 아직 올리기 전에는 그 논문의 변경을 보내지 않고, 분석 요청도 버리지 않는다.
    await syncNow()
    await flushAnalyses()
    const pushedIds = () =>
      server.calls
        .filter((c) => c.path === '/sync/push')
        .flatMap((c) => (c.body as { changes: { row: { paper_id: string } }[] }).changes)
        .map((c) => c.row.paper_id)
    expect(pushedIds()).not.toContain(local)

    await flushUploads()
    expect(await db.uploads.count()).toBe(0)
    expect(await liveRows('annotations', 'p1')).toHaveLength(1)
    expect(await liveRows('reading_progress', 'p1')).toHaveLength(1)
    expect(await db.files.get('p1')).toBeDefined()
    expect(await db.papers.get(local)).toBeUndefined()
    expect(moved).toHaveBeenCalled()
    await syncNow()
    expect(pushedIds()).toEqual(expect.arrayContaining(['p1']))
    window.removeEventListener('hp:uploaded', moved)
  })

  it('맥이 거절한 PDF는 원본·필기와 함께 목록에 남고, 보낼 것으로 세지 않는다', async () => {
    const reject = () => json({ detail: { code: 'NO_TEXT', message: '글자를 못 찾았어요.' } }, 422)
    const server = fakeServer({ 'POST /papers/upload': reject })
    server.offline = true
    const local = await openIncoming(file('scan.pdf'))
    await write('annotations', { paper_id: local, page: 0, kind: 'note', geometry: {} })
    await db.pending.put({ key: `${local}:0:normal`, paper_id: local, idx: 0, level: 'normal' })
    await refreshCounts()
    expect(getStatus()).toMatchObject({ pendingChanges: 1, pendingAnalyses: 1 })

    server.offline = false
    await flushUploads()
    await refreshCounts()
    expect(getStatus()).toMatchObject({ pendingChanges: 0, pendingAnalyses: 0 })
    expect(await localSummaries()).toMatchObject([
      { id: local, title: 'scan', authors: ['맥에 올리지 못함'] },
    ])
    expect((await db.papers.get(local))?.sections[0].markdown).toContain('글자를 못 찾았어요.')
    expect(await db.files.get(local)).toBeDefined()
    expect(await liveRows('annotations', local)).toHaveLength(1)

    // 다시 열면 다시 올려 본다.
    server.offline = true
    expect(await openIncoming(file('scan.pdf'))).toBe(local)
    expect(await localSummaries()).toMatchObject([{ id: local, authors: ['맥에 올리기 대기'] }])
    await forgetPaper(local)
    expect(await localSummaries()).toEqual([])
    await refreshCounts()
    expect(getStatus().pendingChanges).toBe(0)
  })
})

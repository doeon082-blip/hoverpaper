import { readFileSync } from 'node:fs'

import { describe, expect, it, vi } from 'vitest'

import { connect } from '@/lib/native/tauri'

const opened: string[][] = [['/Users/a/Papers/attention.pdf'], []]

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (command: string) =>
    command === 'take_opened_files' ? (opened.shift() ?? []) : new ArrayBuffer(5),
  ),
}))
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(async () => () => {}) }))

describe('데스크톱 파일 연결', () => {
  it('실행하면서 열린 파일을 이름과 내용으로 넘긴다', async () => {
    const got = vi.fn()
    await connect(got)
    expect(got).toHaveBeenCalledWith({
      kind: 'file',
      name: 'attention.pdf',
      data: expect.any(ArrayBuffer),
    })
  })

  it('pdf를 "다음으로 열기"에 올리되 기본 앱은 빼앗지 않는다', () => {
    const conf = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')) as {
      bundle: { fileAssociations: unknown[] }
    }
    expect(conf.bundle.fileAssociations).toContainEqual(
      expect.objectContaining({ ext: ['pdf'], role: 'Viewer', rank: 'Alternate' }),
    )
  })
})

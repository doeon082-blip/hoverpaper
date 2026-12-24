import { describe, expect, it } from 'vitest'

import { handle } from '@/lib/demo/server'
import type { StudyStats } from '@/lib/types'
import { db, rowKey } from '@/sync/db'

describe('체험판 서버의 공부 기록', () => {
  it('연속 일수는 복습뿐 아니라 읽은 날도 센다', async () => {
    const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString()
    for (const [section, ago] of [
      [0, 0],
      [1, 1],
    ]) {
      const row = {
        id: `r${section}`,
        paper_id: 'p',
        section_idx: section,
        read_at: day(ago),
        updated_at: '1',
        device_id: 'd',
        deleted_at: null,
      }
      await db.rows.put({ table: 'reading_progress', key: rowKey('reading_progress', row), paper_id: 'p', row })
    }
    const answer = await handle(new URL('https://demo.invalid/study/stats'), 'GET', null)
    const stats = (await answer.json()) as StudyStats
    expect(stats.streak).toBe(2)
    expect(stats.sections_today).toBe(1)
  })
})

import { describe, expect, it } from 'vitest'

import { rehypeRefs } from '@/lib/rehypeRefs'
import { recordReview, withoutUnsent } from '@/lib/review'
import { hitLink } from '@/lib/searchLink'
import type { StudyCard } from '@/lib/types'
import { db } from '@/sync/db'

const card = (term: string): StudyCard => ({
  term,
  kind: 'term',
  front: term,
  back: '',
  detail: '',
  paper_id: null,
  paper_title: '',
  section_idx: null,
  wrong_answer: null,
  due_at: null,
})

describe('복습 기록', () => {
  it('끊겨 있어도 보낼 목록에 쌓고, 맞힌 카드는 다시 내지 않는다(틀린 카드는 남긴다)', async () => {
    await recordReview('adapter', 'term', 'good')
    await recordReview('lora', 'term', 'again', '  모름  ')
    const queued = await db.outbox.filter((e) => e.table === 'review_log').toArray()
    expect(queued.map((e) => e.row.grade)).toEqual(['good', 'again'])
    expect(queued[1].row.answer).toBe('모름')
    const cards = [card('adapter'), card('lora'), card('other')]
    expect((await withoutUnsent(cards)).map((c) => c.term)).toEqual(['lora', 'other'])
  })
})

describe('참고문헌 번호', () => {
  it('있는 번호만 누를 수 있게 감싸고 코드는 건드리지 않는다', () => {
    const text = (value: string) => ({ type: 'text', value })
    const code = { type: 'element', tagName: 'code', children: [text('a[1]')] }
    const tree = { type: 'root', children: [text('see [1, 3] and [9]'), code] }
    rehypeRefs({ count: 3 })(tree)
    const cites = tree.children.filter((c) => 'tagName' in c && c.tagName === 'cite')
    expect(cites).toHaveLength(2)
    const joined = tree.children
      .slice(0, -1)
      .map((c) => ('value' in c ? c.value : (c as typeof code).children[0].value))
      .join('')
    expect(joined).toBe('see [1, 3] and [9]')
    expect(code.children).toHaveLength(1)
  })
})

describe('검색 결과 주소', () => {
  it('종류에 따라 그 자리를 주소에 담는다', () => {
    const base = { paper_id: 'p', paper_title: 'P', text: 'we argue', page: null }
    expect(hitLink({ ...base, kind: 'highlight', ref_id: 'h1', section_idx: null })).toBe(
      '/papers/p?mark=h1',
    )
    expect(hitLink({ ...base, kind: 'term', ref_id: 'p:lora', section_idx: 2 })).toBe(
      '/papers/p?q=lora&section=2',
    )
    expect(hitLink({ ...base, kind: 'phrase', ref_id: 'x', section_idx: null })).toBe(
      '/papers/p?q=we+argue',
    )
  })
})

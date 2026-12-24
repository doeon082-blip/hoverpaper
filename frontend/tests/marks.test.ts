import { describe, expect, it } from 'vitest'

import { listMarks, marksToMarkdown, plainPart } from '@/lib/reader/marks'
import { findTextRange } from '@/lib/reader/textRange'
import type { Annotation, Section } from '@/lib/types'

const sections = [
  { idx: 0, heading: '1 Introduction', markdown: '', analyzed: false },
  { idx: 1, heading: '2 Method', markdown: '', analyzed: false },
] as Section[]

const row = (values: Partial<Annotation>): Annotation => ({
  id: 'a',
  paper_id: 'p1',
  page: 0,
  kind: 'highlight',
  color: 'yellow',
  quote: null,
  geometry: [],
  source: 'app',
  updated_at: '1',
  device_id: 'd',
  deleted_at: null,
  ...values,
})

describe('내 표시', () => {
  const rows = [
    row({ id: 'pdf', page: 2, quote: 'on the page', geometry: [[0.1, 0.5, 0.4, 0.6]] }),
    row({ id: 'text', quote: 'low-rank adapter', geometry: { view: 'text', section: 1 } as never }),
    row({ id: 'note', kind: 'note', geometry: { x: 0.2, y: 0.3, text: '다시 보기' } }),
    row({ id: 'ink', kind: 'ink', quote: null, geometry: [[0.1, 0.1, 0.5]] }),
  ]

  it('본문 순서, 쪽 순서로 모으고 글 없는 펜 획은 뺀다', () => {
    const marks = listMarks(rows, sections)
    expect(marks.map((m) => [m.id, m.where, m.text])).toEqual([
      ['text', '본문 · 2 Method', 'low-rank adapter'],
      ['note', 'PDF 1쪽', '다시 보기'],
      ['pdf', 'PDF 3쪽', 'on the page'],
    ])
    expect(marks[0].at).toEqual({ view: 'text', section: 1 })
    expect(marks[2].at).toEqual({ view: 'pdf', page: 2, top: 0.5 })
  })

  it('마크다운으로 옮긴다', () => {
    expect(marksToMarkdown('Widgets', listMarks(rows.slice(1, 3), sections))).toBe(
      '# Widgets\n\n- 형광펜 (본문 · 2 Method): low-rank adapter\n- 메모 (PDF 1쪽): 다시 보기\n',
    )
  })

  it('수식·강조 기호를 피해 본문에서 찾을 수 있는 가장 긴 조각을 고른다', () => {
    expect(plainPart('The rank $r$ is **much** smaller than the width')).toBe(
      'smaller than the width',
    )
    expect(plainPart('plain sentence')).toBe('plain sentence')
  })
})

describe('근거 찾기', () => {
  it('대소문자·따옴표 모양·끝 마침표가 달라도 찾는다', () => {
    const root = document.createElement('div')
    root.innerHTML = '<p>We Freeze the “weights” of the model.</p>'
    expect(findTextRange(root, 'we freeze the "weights".')?.toString()).toBe(
      'We Freeze the “weights”',
    )
  })
})


it('소문자로 바꾸면 길어지는 글자(İ)가 앞에 있어도 자리가 밀리지 않는다', () => {
  const root = document.createElement('div')
  root.textContent = 'İİİ The Adapter is small.'
  expect(findTextRange(root, 'the adapter is small')?.toString()).toBe('The Adapter is small')
})

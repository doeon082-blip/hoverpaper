import { describe, expect, it } from 'vitest'

import { buildReport, mailLink, reportText, type ReportSource } from '@/lib/report'
import type { Annotation, SyncRow } from '@/lib/types'

// 기기 시간대와 상관없게 '내 시각'으로 만든다.
const at = (day: number, hour = 10) => new Date(2026, 11, day, hour)
const NOW = at(24, 15)
const stamp = (day: number) => `${at(day).getTime()}-0000-dev`
const row = (extra: Record<string, unknown>): SyncRow => ({
  id: String(Math.random()),
  updated_at: stamp(24),
  device_id: 'dev',
  deleted_at: null,
  ...extra,
})
const mark = (extra: Partial<Annotation>): Annotation =>
  row({
    paper_id: 'p1',
    page: 0,
    kind: 'highlight',
    color: 'pink',
    quote: 'We freeze the weights.',
    geometry: [],
    source: 'app',
    ...extra,
  }) as Annotation

const source = (): ReportSource => ({
  progress: [
    row({ paper_id: 'p1', section_idx: 0, read_at: at(24).toISOString() }),
    row({ paper_id: 'p1', section_idx: 1, read_at: at(23).toISOString() }),
    row({ paper_id: 'p2', section_idx: 0, read_at: at(1).toISOString() }),
  ],
  reviews: [
    row({ term: 'adapter', kind: 'term', grade: 'good', reviewed_at: at(22).toISOString() }),
    row({ term: 'lora', kind: 'term', grade: 'again', reviewed_at: at(22).toISOString() }),
    row({ term: 'q', kind: 'question', grade: 'again', reviewed_at: at(22).toISOString() }),
    row({ term: 'old', kind: 'term', grade: 'good', reviewed_at: at(2).toISOString() }),
  ],
  states: [
    row({ term: 'rank', kind: 'term', state: 'fuzzy', updated_at: stamp(24) }),
    row({ term: 'adapter', kind: 'term', state: 'unknown', updated_at: stamp(3) }),
    row({ term: 'lora', kind: 'term', state: 'known', updated_at: stamp(23) }),
    row({ term: 'gone', kind: 'term', state: 'unknown', deleted_at: stamp(24) }),
  ],
  marks: [
    mark({}),
    mark({ kind: 'note', color: null, quote: null, geometry: { x: 0, y: 0, text: '다시 읽기' } }),
    mark({ paper_id: 'p2', updated_at: stamp(1), quote: '옛날 것' }),
  ],
  titles: [
    { id: 'p1', title: 'Widgets' },
    { id: 'p2', title: 'Gadgets' },
  ],
  vocab: [{ term: 'Adapter', short_def: '덧붙이는 작은 층' }],
})

describe('공부 리포트 모으기', () => {
  it('이번 주 것만 세고, 확인 질문은 기억률에서 뺀다', () => {
    const report = buildReport(source(), 7, NOW)
    expect(report.sections).toBe(2)
    expect(report.cards).toBe(2)
    expect(report.remembered).toBe(0.5)
    expect(report.highlights).toBe(1)
    expect(report.notes).toBe(1)
    expect(report.marked).toEqual({ unknown: 0, fuzzy: 1, known: 1 })
    expect(report.papers.map((p) => [p.title, p.sections])).toEqual([['Widgets', 2]])
    expect(report.papers[0].marks.map((m) => [m.label, m.text])).toEqual([
      ['분홍 형광펜', 'We freeze the weights.'],
      ['메모', '다시 읽기'],
    ])
  })

  it('전체를 고르면 예전 것도 모은다', () => {
    const report = buildReport(source(), 'all', NOW)
    expect(report.sections).toBe(3)
    expect(report.cards).toBe(3)
    expect(report.papers.map((p) => p.title)).toEqual(['Widgets', 'Gadgets'])
    expect(report.marked.unknown).toBe(1)
  })

  it('아직 헷갈리는 낱말은 몰라 먼저, 뜻은 단어장에서 붙인다(지운 표시는 뺀다)', () => {
    expect(buildReport(source(), 7, NOW).hard).toEqual([
      { term: 'Adapter', meaning: '덧붙이는 작은 층', state: 'unknown' },
      { term: 'rank', meaning: '', state: 'fuzzy' },
    ])
  })

  it('같은 낱말이 용어와 영어 단어로 둘 다 있어도 한 번만', () => {
    const data = source()
    data.states.push(row({ term: 'Rank', kind: 'english', state: 'fuzzy', updated_at: stamp(20) }))
    expect(buildReport(data, 7, NOW).hard.map((w) => w.term)).toEqual(['Adapter', 'rank'])
  })

  it('연속 일수는 서버와 같게: 읽기·복습한 날이 이어진 만큼', () => {
    // 24·23·22일에 했고 21일은 없다.
    expect(buildReport(source(), 7, NOW).streak).toBe(3)
    // 오늘 아직 안 했어도 어제까지 이어졌으면 끊기지 않는다.
    expect(buildReport(source(), 7, at(25, 9)).streak).toBe(3)
    expect(buildReport(source(), 7, at(26, 9)).streak).toBe(0)
  })
})

describe('공부 리포트 보내기', () => {
  it('글에는 요약·헷갈리는 낱말·논문별 표시가 들어간다', () => {
    const text = reportText(buildReport(source(), 7, NOW))
    expect(text).toContain('HoverPaper 공부 리포트 (12월 18일~12월 24일)')
    expect(text).toContain('읽은 섹션 2개 (논문 1편)')
    expect(text).toContain('복습한 카드 2장, 기억한 비율 50%')
    expect(text).toContain('- Adapter (몰라): 덧붙이는 작은 층')
    expect(text).toContain('[Widgets] 섹션 2개')
    expect(text).toContain('- 분홍 형광펜: We freeze the weights.')
  })

  it('수식 글자(두 칸짜리)가 자르는 자리에 걸려도 깨지지 않는다', () => {
    const data = source()
    data.marks = [mark({ quote: `${'a'.repeat(199)}𝑥𝑦` })]
    const report = buildReport(data, 7, NOW)
    expect(() => mailLink('', report)).not.toThrow()
    expect(reportText(report)).toContain(`${'a'.repeat(199)}𝑥…`)
  })

  it('메일 링크는 받는 주소를 그대로 두고 줄바꿈을 CRLF로 적는다', () => {
    const link = mailLink(' me@example.com ', buildReport(source(), 7, NOW))
    expect(link.startsWith('mailto:me@example.com?subject=')).toBe(true)
    expect(link).toContain('%0D%0A')
    expect(decodeURIComponent(link)).toContain('공부 리포트 (12월 18일~12월 24일)')
  })

  it('주소 모양이 아니면 받는 사람을 비운다', () => {
    const report = buildReport(source(), 7, NOW)
    expect(mailLink('me@example.com?bcc=x@y.z', report).startsWith('mailto:?subject=')).toBe(true)
    expect(mailLink('', report).startsWith('mailto:?subject=')).toBe(true)
  })

  it('너무 길면 줄여서 보내고 그렇다고 적는다', () => {
    const many = source()
    many.marks = Array.from({ length: 400 }, (_, i) =>
      mark({ quote: `아주 긴 문장 ${i} `.repeat(20) }),
    )
    const link = mailLink('', buildReport(many, 7, NOW))
    expect(link.length).toBeLessThan(31_000)
    expect(decodeURIComponent(link)).toContain('길어서 줄였어요')
  })
})

/** 공부 리포트: 기간 동안 읽고, 표시하고, 복습한 것을 이 기기의 기록에서 모은다. AI를 쓰지 않는다. */

import { termKey } from './highlight'
import { COLOR_LABEL, STATE_LABEL, type HighlightColor } from './labels'
import type { Annotation, KnowState, NoteGeometry, SyncRow, VocabEntry } from './types'

export type ReportRange = 7 | 30 | 'all'

export interface ReportSource {
  progress: SyncRow[]
  reviews: SyncRow[]
  states: SyncRow[]
  marks: Annotation[]
  titles: { id: string; title: string }[]
  vocab: Pick<VocabEntry, 'term' | 'short_def'>[]
}

interface ReportMark {
  id: string
  label: string
  text: string
}

interface ReportPaper {
  id: string
  title: string
  sections: number
  marks: ReportMark[]
}

export interface Report {
  from: Date | null
  to: Date
  sections: number
  papers: ReportPaper[]
  /** 복습한 카드 수(확인 질문 제외)와 '다시'가 아니었던 비율. */
  cards: number
  remembered: number | null
  highlights: number
  notes: number
  marked: Record<KnowState, number>
  /** 지금 '몰라'·'헷갈려'인 낱말. 기간과 상관없다. */
  hard: { term: string; meaning: string; state: 'unknown' | 'fuzzy' }[]
  streak: number
}

const HARD_LIMIT = 15
const MARK_CHARS = 200
const MAIL_LIMIT = 30_000

const day = (ms: number) => new Date(ms).toDateString()
/** 논리 시계("밀리초-카운터-기기")의 앞부분. */
const stampMs = (row: SyncRow) => Number(String(row.updated_at).slice(0, 13))

function colorName(color: string | null): string {
  return color && color in COLOR_LABEL ? `${COLOR_LABEL[color as HighlightColor]} ` : ''
}

function toReportMark(row: Annotation): ReportMark {
  const note = row.kind === 'note'
  const text = note ? (row.geometry as NoteGeometry).text : (row.quote ?? '')
  const label = note ? '메모' : row.kind === 'ink' ? '펜 밑줄' : `${colorName(row.color)}형광펜`
  return { id: row.id, label, text: text.replace(/\s+/g, ' ').trim() }
}

/** 서버(services/study.py)와 같은 규칙: 읽거나 복습한 날. 오늘 아직이면 어제부터 센다. 체험판도 쓴다. */
export function streakOf(times: number[], now: Date): number {
  const active = new Set(times.filter(Number.isFinite).map(day))
  const cursor = new Date(now)
  if (!active.has(cursor.toDateString())) cursor.setDate(cursor.getDate() - 1)
  let streak = 0
  while (active.has(cursor.toDateString())) {
    streak += 1
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

export function buildReport(source: ReportSource, range: ReportRange, now: Date = new Date()): Report {
  const from = range === 'all' ? null : new Date(now.getFullYear(), now.getMonth(), now.getDate() - (range - 1))
  const within = (ms: number) => from === null || ms >= from.getTime()
  const live = <T extends SyncRow>(rows: T[]) => rows.filter((r) => !r.deleted_at)

  const read = live(source.progress)
  const reviews = live(source.reviews)
  const states = live(source.states)
  const readNow = read.filter((r) => within(Date.parse(String(r.read_at))))
  const cards = reviews.filter((r) => r.kind !== 'question' && within(Date.parse(String(r.reviewed_at))))
  const marks = live(source.marks)
    .filter((r) => within(stampMs(r)))
    .map((row) => ({ row, mark: toReportMark(row) }))
    .filter(({ mark }) => mark.text)

  // 논문은 가장 최근에 손댄 것부터.
  const latest = new Map<string, number>()
  const touch = (id: unknown, ms: number) =>
    latest.set(String(id), Math.max(ms, latest.get(String(id)) ?? 0))
  readNow.forEach((r) => touch(r.paper_id, Date.parse(String(r.read_at))))
  marks.forEach(({ row }) => touch(row.paper_id, stampMs(row)))
  const titles = new Map(source.titles.map((p) => [p.id, p.title]))
  const papers = [...latest]
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => ({
      id,
      title: titles.get(id) ?? '제목을 모르는 논문',
      sections: readNow.filter((r) => r.paper_id === id).length,
      marks: marks.filter(({ row }) => row.paper_id === id).map(({ mark }) => mark),
    }))

  const count = (state: KnowState) =>
    states.filter((r) => r.state === state && within(stampMs(r))).length

  const words = new Map(source.vocab.map((v) => [termKey(v.term), v]))
  // 같은 낱말이 용어·영어 단어 둘 다면 앞의 것(몰라, 최근) 하나만.
  const listed = new Set<string>()
  const hard = states
    .filter((r) => r.state === 'unknown' || r.state === 'fuzzy')
    .sort((a, b) => (a.state === b.state ? stampMs(b) - stampMs(a) : a.state === 'unknown' ? -1 : 1))
    .filter((r) => {
      const key = termKey(String(r.term))
      if (listed.has(key)) return false
      listed.add(key)
      return true
    })
    .slice(0, HARD_LIMIT)
    .map((r) => {
      const word = words.get(termKey(String(r.term)))
      return {
        term: word?.term ?? String(r.term),
        meaning: word?.short_def ?? '',
        state: r.state as 'unknown' | 'fuzzy',
      }
    })

  return {
    from,
    to: now,
    sections: readNow.length,
    papers,
    cards: cards.length,
    remembered: cards.length ? cards.filter((r) => r.grade !== 'again').length / cards.length : null,
    highlights: marks.filter(({ row }) => row.kind !== 'note').length,
    notes: marks.filter(({ row }) => row.kind === 'note').length,
    marked: { known: count('known'), fuzzy: count('fuzzy'), unknown: count('unknown') },
    hard,
    streak: streakOf(
      [
        ...read.map((r) => Date.parse(String(r.read_at))),
        ...reviews.map((r) => Date.parse(String(r.reviewed_at))),
      ],
      now,
    ),
  }
}

const date = (d: Date) => `${d.getMonth() + 1}월 ${d.getDate()}일`

/** 글자 단위로 자른다. 수식 글자처럼 두 칸짜리를 반으로 자르면 메일 주소를 못 만든다. */
function clip(text: string): string {
  const chars = Array.from(text)
  return chars.length > MARK_CHARS ? `${chars.slice(0, MARK_CHARS).join('')}…` : text
}

export function reportTitle(report: Report): string {
  const period = report.from ? `${date(report.from)}~${date(report.to)}` : `처음부터 ${date(report.to)}까지`
  return `HoverPaper 공부 리포트 (${period})`
}

/** 복사·메일에 같이 쓰는 글. */
export function reportText(report: Report): string {
  const rate = report.remembered === null ? '' : `, 기억한 비율 ${Math.round(report.remembered * 100)}%`
  const lines = [
    reportTitle(report),
    '',
    '■ 한눈에',
    `- 읽은 섹션 ${report.sections}개 (논문 ${report.papers.length}편)`,
    `- 복습한 카드 ${report.cards}장${rate}`,
    `- 형광펜·밑줄 ${report.highlights}개, 메모 ${report.notes}개`,
    `- 새로 표시한 낱말: 몰라 ${report.marked.unknown} · 헷갈려 ${report.marked.fuzzy} · 알아 ${report.marked.known}`,
    `- 연속 ${report.streak}일`,
  ]
  if (report.hard.length) {
    lines.push('', '■ 아직 헷갈리는 낱말')
    for (const word of report.hard) {
      const meaning = word.meaning ? `: ${word.meaning}` : ''
      lines.push(`- ${word.term} (${STATE_LABEL[word.state]})${meaning}`)
    }
  }
  if (report.papers.length) lines.push('', '■ 논문별')
  for (const paper of report.papers) {
    lines.push(`[${paper.title}] 섹션 ${paper.sections}개`)
    for (const mark of paper.marks) {
      lines.push(`- ${mark.label}: ${clip(mark.text)}`)
    }
  }
  return lines.join('\n')
}

export const isMailAddress = (text: string): boolean =>
  /^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(text.trim())

/**
 * 메일 앱을 여는 주소. 비밀번호나 서버 없이 내 메일 앱에서 보낸다.
 * 주소 모양이 아니면 받는 사람을 비워 둔다(주소 칸으로 다른 머리말이 끼어들지 않게).
 */
export function mailLink(address: string, report: Report): string {
  const to = isMailAddress(address) ? address.trim() : ''
  const note = "(길어서 줄였어요. 전체는 '복사'로 붙여 넣어 주세요)"
  // PDF에서 뽑은 글에 짝 없는 반쪽 글자가 섞일 수 있어 뺀다(있으면 인코딩이 실패한다).
  const encode = (text: string) =>
    encodeURIComponent(text.replace(/\p{Cs}/gu, '').replace(/\n/g, '\r\n'))
  const lines = reportText(report).split('\n')
  let body = encode(lines.join('\n'))
  if (body.length > MAIL_LIMIT) {
    let size = encode(`\n${note}`).length
    let keep = 0
    while (keep < lines.length && size + encode(`${lines[keep]}\n`).length <= MAIL_LIMIT) {
      size += encode(`${lines[keep]}\n`).length
      keep += 1
    }
    body = encode([...lines.slice(0, keep), note].join('\n'))
  }
  return `mailto:${encodeURIComponent(to).replace(/%40/g, '@')}?subject=${encode(reportTitle(report))}&body=${body}`
}

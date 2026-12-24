/** 내가 남긴 표시(형광펜·펜 밑줄·메모)를 읽는 순서로 모은다. 화면과 복사가 같이 쓴다. */

import type { Annotation, NoteGeometry, Rect, Section, StrokePoint } from './types'

export type MarkPlace =
  | { view: 'text'; section: number; start?: number }
  | { view: 'pdf'; page: number; top: number }

export interface Mark {
  id: string
  label: '형광펜' | '펜 밑줄' | '메모'
  color: string | null
  where: string
  text: string
  at: MarkPlace
  row: Annotation
}

const LABEL = { highlight: '형광펜', ink: '펜 밑줄', note: '메모' } as const

function placeOf(row: Annotation): MarkPlace {
  if (row.kind === 'note') {
    return { view: 'pdf', page: row.page, top: (row.geometry as NoteGeometry).y }
  }
  const text = row.geometry as unknown as { view?: string; section?: number; start?: number }
  if (text.view === 'text') {
    return { view: 'text', section: text.section ?? row.page, start: text.start }
  }
  const points = row.geometry as Rect[] | StrokePoint[]
  return { view: 'pdf', page: row.page, top: points[0]?.[1] ?? 0 }
}

/** 본문 표시가 먼저(섹션 순), 그다음 원본 PDF(쪽, 위치 순). */
function order(at: MarkPlace): number {
  return at.view === 'text' ? at.section : 1_000_000 + at.page + at.top
}

export function listMarks(rows: Annotation[], sections: Section[]): Mark[] {
  return rows
    .map((row) => {
      const at = placeOf(row)
      const text = row.kind === 'note' ? (row.geometry as NoteGeometry).text : (row.quote ?? '')
      const where =
        at.view === 'text'
          ? `본문 · ${sections[at.section]?.heading || `섹션 ${at.section + 1}`}`
          : `PDF ${at.page + 1}쪽`
      return { id: row.id, label: LABEL[row.kind], color: row.color, where, text, at, row }
    })
    .filter((mark) => mark.text.trim().length > 0)
    .sort((a, b) => order(a.at) - order(b.at))
}

export function marksToMarkdown(title: string, marks: Mark[]): string {
  const lines = marks.map(
    (m) => `- ${m.label} (${m.where}): ${m.text.replace(/\s+/g, ' ').trim()}`,
  )
  return `# ${title}\n\n${lines.join('\n')}\n`
}

/** 마크다운 원문의 근거 문장은 화면 글과 다를 수 있어, 기호 없는 가장 긴 조각으로도 찾는다. */
export function plainPart(quote: string): string {
  const parts = quote
    .split(/\$[^$]*\$|[*_`]+/)
    .map((part) => part.trim())
    .sort((a, b) => b.length - a.length)
  return parts[0] ?? ''
}

/** 본문 형광펜의 자리 계산. 왜: 겹쳐 칠하면 색이 쌓이고, 지울 것을 알 수 없었다. */

import { head } from './text'
import { findSpan, flatten, spanRange, type Flat, type Span } from './textRange'

export interface TextMark {
  id: string
  color: string
  quote: string
  /** 칠한 글이 시작한 자리. 옛 기록에는 없다. */
  start?: number
}

export type HighlightPlan =
  | { kind: 'outside' }
  | { kind: 'same' }
  | { kind: 'paint'; remove: string[]; quote: string; start: number }

/** 고른 범위 안에 든 글자의 처음과 끝(앞뒤 공백 제외). 이 글 밖을 골랐으면 null. */
function spanOf({ text, positions }: Flat, range: Range): Span | null {
  let start = -1
  let end = -1
  positions.forEach(({ node, offset }, i) => {
    if (text[i] === ' ') return
    if (range.comparePoint(node, offset) < 0 || range.comparePoint(node, offset + 1) > 0) return
    if (start < 0) start = i
    end = i + 1
  })
  return start < 0 ? null : { start, end }
}

const overlaps = (a: Span, b: Span): boolean => a.start < b.end && b.start < a.end

function located(flat: Flat, marks: TextMark[]): { mark: TextMark; span: Span }[] {
  return marks.flatMap((mark) => {
    const span = findSpan(flat, mark.quote, mark.start)
    return span ? [{ mark, span }] : []
  })
}

/** 고른 자리를 칠할 때 할 일: 겹치는 것은 지우고 하나로 합쳐 새 색으로 칠한다. */
export function planHighlight(
  root: Node,
  marks: TextMark[],
  range: Range,
  color: string,
): HighlightPlan {
  const flat = flatten(root)
  const picked = spanOf(flat, range)
  if (!picked) return { kind: 'outside' }
  const over = located(flat, marks).filter(({ span }) => overlaps(span, picked))
  const [only] = over
  if (
    over.length === 1 &&
    only.mark.color === color &&
    only.span.start <= picked.start &&
    picked.end <= only.span.end
  ) {
    return { kind: 'same' }
  }
  const start = Math.min(picked.start, ...over.map(({ span }) => span.start))
  const end = Math.max(picked.end, ...over.map(({ span }) => span.end))
  return {
    kind: 'paint',
    remove: over.map(({ mark }) => mark.id),
    quote: head(flat.text.slice(start, end).trim(), 5000),
    start,
  }
}

/** 고른 범위에 걸친 형광펜. */
export function marksIn(root: Node, marks: TextMark[], range: Range): string[] {
  const flat = flatten(root)
  const picked = spanOf(flat, range)
  if (!picked) return []
  return located(flat, marks)
    .filter(({ span }) => overlaps(span, picked))
    .map(({ mark }) => mark.id)
}

/** 누른 자리에 걸친 형광펜과 그 줄의 사각형(화면 좌표). CSS 하이라이트는 누를 수 없어 직접 잰다. */
export function marksAt(
  root: Node,
  marks: TextMark[],
  x: number,
  y: number,
): { ids: string[]; rect: DOMRect } | null {
  const flat = flatten(root)
  const ids: string[] = []
  let at: DOMRect | null = null
  for (const { mark, span } of located(flat, marks)) {
    const rects = Array.from(spanRange(flat, span).getClientRects?.() ?? [])
    const hit = rects.find((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)
    if (!hit) continue
    ids.push(mark.id)
    at ??= hit
  }
  return at ? { ids, rect: at } : null
}

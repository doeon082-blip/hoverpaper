/** 원본 PDF 형광펜의 겹침 처리. 왜: 반투명 사각형이 겹쳐 색이 진하게 쌓였다. */

import { head } from '@/lib/text'
import type { Annotation, Rect } from '@/lib/types'

import { mergeRects } from './coords'

/** 옆 줄이 살짝 걸친 것은 빼고, 같은 줄에서 겹치는가. */
export function rectsOverlap(a: Rect[], b: Rect[]): boolean {
  return a.some((x) =>
    b.some((y) => {
      const width = Math.min(x[2], y[2]) - Math.max(x[0], y[0])
      const height = Math.min(x[3], y[3]) - Math.max(x[1], y[1])
      return width > 0.002 && height > 0.5 * Math.min(x[3] - x[1], y[3] - y[1])
    }),
  )
}

/** inner의 모든 조각이 outer 안에 있는가. 글자 크기 오차만큼은 봐준다. */
function covered(inner: Rect[], outer: Rect[]): boolean {
  const slack = 0.005
  return inner.every((i) =>
    outer.some(
      (o) =>
        i[0] >= o[0] - slack &&
        i[1] >= o[1] - slack &&
        i[2] <= o[2] + slack &&
        i[3] <= o[3] + slack,
    ),
  )
}

/** 겹친 두 인용문을 하나로. 앞의 끝과 뒤의 처음이 같으면 한 번만 쓴다. */
export function joinQuotes(first: string, second: string): string {
  if (first.includes(second)) return first
  if (second.includes(first)) return second
  for (let size = Math.min(first.length, second.length); size > 0; size--) {
    if (first.endsWith(second.slice(0, size))) return first + second.slice(size)
  }
  return `${first} ${second}`
}

/** 읽는 순서: 위에서 아래, 같은 줄이면 왼쪽부터. */
function reading(a: Rect[], b: Rect[]): number {
  const [x] = mergeRects(a)
  const [y] = mergeRects(b)
  if (!x || !y) return 0
  return Math.abs(x[1] - y[1]) < (x[3] - x[1]) / 2 ? x[0] - y[0] : x[1] - y[1]
}

export function planPdfHighlight(
  existing: Annotation[],
  quote: string,
  rects: Rect[],
  color: string,
): { kind: 'same' } | { kind: 'paint'; remove: Annotation[]; quote: string; rects: Rect[] } {
  const over = existing.filter(
    (a) => a.kind === 'highlight' && rectsOverlap(a.geometry as Rect[], rects),
  )
  if (over.length === 1 && over[0].color === color && covered(rects, over[0].geometry as Rect[])) {
    return { kind: 'same' }
  }
  const parts = [
    ...over.map((a) => ({ quote: a.quote ?? '', rects: a.geometry as Rect[] })),
    { quote, rects },
  ].sort((a, b) => reading(a.rects, b.rects))
  return {
    kind: 'paint',
    remove: over,
    quote: head(parts.map((p) => p.quote).reduce(joinQuotes), 5000),
    rects: mergeRects(parts.flatMap((p) => p.rects)),
  }
}

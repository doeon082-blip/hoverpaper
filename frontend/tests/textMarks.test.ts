import { afterEach, describe, expect, it } from 'vitest'

import { marksAt, marksIn, planHighlight, type TextMark } from '@/lib/reader/textMarks'
import { findTextRange } from '@/lib/reader/textRange'
import { joinQuotes, planPdfHighlight, rectsOverlap } from '@/pdf/marks'
import type { Annotation, Rect } from '@/lib/types'

function page(): HTMLElement {
  const root = document.createElement('div')
  root.innerHTML = '<p>memory helps <mark>memory</mark> last.</p>\n<p>We freeze the weights.</p>'
  document.body.append(root)
  return root
}

/** 화면에서 끌어 고른 것처럼: needle이 든 n번째 글 조각을 고른다. */
function pick(root: HTMLElement, needle: string, nth = 0): Range {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let seen = 0
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const at = node.data.indexOf(needle)
    if (at < 0 || seen++ < nth) continue
    const range = document.createRange()
    range.setStart(node, at)
    range.setEnd(node, at + needle.length)
    return range
  }
  throw new Error(`${needle} 없음`)
}

describe('수식이 있는 문단', () => {
  /** KaTeX가 그린 모양: 숨은 MathML·TeX 원문 + 보이는 글자. */
  const math = (tex: string) =>
    `<span class="katex"><span class="katex-mathml"><math><mi>${tex}</mi><annotation>${tex}</annotation></math></span>` +
    `<span class="katex-html" aria-hidden="true">${tex}\u200b</span></span>`

  it('수식이 늦게 그려져도 같은 글로 읽어, 칠한 자리를 다시 찾는다', () => {
    const before = document.createElement('div')
    before.innerHTML = '<p>Later <code class="math-inline">r</code> is small.</p>'
    const after = document.createElement('div')
    after.innerHTML = `<p>Later ${math('r')} is small.</p>`
    document.body.append(before, after)
    const range = document.createRange()
    range.selectNodeContents(after)
    const plan = planHighlight(after, [], range, 'yellow')
    expect(plan).toMatchObject({ kind: 'paint', quote: 'Later r is small.' })
    expect(findTextRange(before, 'Later r is small.')).not.toBeNull()
    expect(findTextRange(after, 'Later r is small.')).not.toBeNull()
  })
})

const mark = (id: string, quote: string, start?: number, color = 'yellow'): TextMark => ({
  id,
  color,
  quote,
  start,
})

afterEach(() => {
  document.body.innerHTML = ''
})

describe('본문 형광펜', () => {
  it('같은 낱말이 여럿이면 고른 자리를 칠한다', () => {
    const root = page()
    const plan = planHighlight(root, [], pick(root, 'memory', 1), 'green')
    expect(plan).toEqual({ kind: 'paint', remove: [], quote: 'memory', start: 13 })
    expect(findTextRange(root, 'memory', 13)?.startContainer.parentElement?.tagName).toBe('MARK')
    expect(findTextRange(root, 'memory')?.startOffset).toBe(0) // 자리를 모르는 옛 기록은 처음 것
  })

  it('겹쳐 칠하면 하나로 합치고 새 색을 쓴다', () => {
    const root = page()
    const marks = [mark('a', 'freeze the', 29)]
    const plan = planHighlight(root, marks, pick(root, 'the weights'), 'pink')
    expect(plan).toEqual({ kind: 'paint', remove: ['a'], quote: 'freeze the weights', start: 29 })
  })

  it('두 형광펜에 걸쳐 고르면 둘 다 합친다', () => {
    const root = page()
    const marks = [mark('a', 'We', 26), mark('b', 'weights', 40)]
    const plan = planHighlight(root, marks, pick(root, 'e freeze the w'), 'yellow')
    expect(plan).toMatchObject({ remove: ['a', 'b'], quote: 'We freeze the weights' })
  })

  it('같은 색이 이미 덮은 곳은 다시 칠하지 않는다', () => {
    const root = page()
    const marks = [mark('a', 'We freeze the weights', 26)]
    expect(planHighlight(root, marks, pick(root, 'freeze'), 'yellow')).toEqual({ kind: 'same' })
    expect(planHighlight(root, marks, pick(root, 'freeze'), 'blue')).toMatchObject({
      remove: ['a'],
      quote: 'We freeze the weights',
    })
  })

  it('본문 밖을 고르면 칠하지 않는다', () => {
    const root = page()
    const outside = document.createElement('p')
    outside.textContent = '제목'
    document.body.prepend(outside)
    expect(planHighlight(root, [], pick(outside, '제목'), 'yellow')).toEqual({ kind: 'outside' })
  })

  it('고른 범위와 누른 자리에 걸친 형광펜을 찾는다', () => {
    const root = page()
    const marks = [mark('a', 'freeze the', 29), mark('b', 'last', 20)]
    expect(marksIn(root, marks, pick(root, 'the weights'))).toEqual(['a'])

    // jsdom에는 글자 사각형이 없어 'freeze the'만 (10,10)~(90,30)에 있다고 둔다.
    const rect = { left: 10, top: 10, right: 90, bottom: 30, width: 80, height: 20 }
    Range.prototype.getClientRects = function (this: Range) {
      return (this.toString() === 'freeze the' ? [rect] : []) as unknown as DOMRectList
    }
    try {
      expect(marksAt(root, marks, 50, 20)).toEqual({ ids: ['a'], rect })
      expect(marksAt(root, marks, 200, 20)).toBeNull()
    } finally {
      delete (Range.prototype as Partial<Range>).getClientRects
    }
  })
})

const highlight = (id: string, quote: string, rects: Rect[], color = 'yellow') =>
  ({ id, kind: 'highlight', page: 0, color, quote, geometry: rects }) as unknown as Annotation

describe('원본 PDF 형광펜', () => {
  it('옆 줄이 살짝 걸친 것은 겹침이 아니다', () => {
    const line1: Rect = [0.1, 0.1, 0.5, 0.12]
    const line2: Rect = [0.1, 0.119, 0.5, 0.139]
    expect(rectsOverlap([line1], [line2])).toBe(false)
    expect(rectsOverlap([line1], [[0.4, 0.1001, 0.7, 0.12]])).toBe(true)
  })

  it('겹친 글은 한 번만 잇는다', () => {
    expect(joinQuotes('We freeze the', 'the weights')).toBe('We freeze the weights')
    expect(joinQuotes('We freeze the weights', 'freeze')).toBe('We freeze the weights')
    expect(joinQuotes('freeze', 'weights')).toBe('freeze weights')
  })

  it('겹쳐 칠하면 하나로 합치고, 같은 색이 덮은 곳은 그대로 둔다', () => {
    const old = highlight('a', 'We freeze the', [[0.1, 0.1, 0.4, 0.12]])
    expect(planPdfHighlight([old], 'the weights', [[0.3, 0.1, 0.6, 0.12]], 'pink')).toEqual({
      kind: 'paint',
      remove: [old],
      quote: 'We freeze the weights',
      rects: [[0.1, 0.1, 0.6, 0.12]],
    })
    const inside: Rect[] = [[0.15, 0.1, 0.3, 0.12]]
    expect(planPdfHighlight([old], 'freeze', inside, 'yellow')).toEqual({ kind: 'same' })
    expect(planPdfHighlight([old], 'other', [[0.1, 0.5, 0.4, 0.52]], 'yellow')).toMatchObject({
      remove: [],
      quote: 'other',
    })
  })
})

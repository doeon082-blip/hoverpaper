/** pdf.js 글자 층에서 낱말·용어의 자리를 페이지 비율 좌표로 읽는다(화면 배치가 필요해 E2E에서 검증). */

import { findRanges, termKey, type Matcher } from '@/lib/highlight'
import { head } from '@/lib/text'
import type { Rect, StrokePoint } from '@/lib/types'

import { boxesUnderStroke, mergeRects, toPageRect, type Box } from './coords'
import type { TermSpot } from './HighlightLayer'

function textNodes(layer: Element): Text[] {
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text)
  return nodes
}

function rectsOf(node: Text, start: number, end: number, page: Box): Rect[] {
  const range = document.createRange()
  range.setStart(node, start)
  range.setEnd(node, end)
  return Array.from(range.getClientRects?.() ?? [], (r) => toPageRect(r, page))
}

export function termSpots(
  layer: Element,
  page: Box,
  matchers: Matcher[],
  repeats: 'all' | 'faint' | 'none',
): TermSpot[] {
  const spots: TermSpot[] = []
  const seen = new Set<string>()
  for (const node of textNodes(layer)) {
    for (const { start, end, term } of findRanges(node.data, matchers)) {
      const key = termKey(term.term)
      const repeat = repeats !== 'all' && seen.has(key)
      seen.add(key)
      if (repeat && repeats === 'none') continue
      for (const rect of rectsOf(node, start, end, page)) {
        spots.push({ rect, term, key, repeat })
      }
    }
  }
  return spots
}

/** 펜 획 아래에 있는 낱말들(읽는 순서). */
export function wordsUnder(layer: Element, page: Box, stroke: StrokePoint[]): string[] {
  const words: { text: string; rect: Rect }[] = []
  const ys = stroke.map((p) => p[1])
  const [top, bottom] = [Math.min(...ys) - 0.05, Math.max(...ys) + 0.02]
  for (const node of textNodes(layer)) {
    const box = node.parentElement?.getBoundingClientRect()
    if (!box) continue
    const [, y0, , y1] = toPageRect(box, page)
    if (y1 < top || y0 > bottom) continue
    for (const match of node.data.matchAll(/[A-Za-z][A-Za-z-]*/g)) {
      const [rect] = rectsOf(node, match.index, match.index + match[0].length, page)
      if (rect) words.push({ text: match[0], rect })
    }
  }
  return boxesUnderStroke(stroke, words).map((w) => w.text)
}

/** 지금 고른 글의 자리. 페이지 밖 선택은 null. */
export function selectionIn(pageElement: Element): { quote: string; rects: Rect[] } | null {
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (!pageElement.contains(range.startContainer)) return null
  const page = pageElement.getBoundingClientRect()
  const rects = mergeRects(Array.from(range.getClientRects(), (r) => toPageRect(r, page)))
  const quote = head(selection.toString().trim(), 5000)
  return rects.length > 0 && quote ? { quote, rects } : null
}

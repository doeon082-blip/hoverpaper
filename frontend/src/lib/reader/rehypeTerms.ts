/**
 * 마크다운을 그리기 직전에 용어를 <mark>로 감싼다.
 * 수식과 코드는 rehype-katex 전에는 <code>라서, code·pre를 건너뛰면 둘 다 보호된다.
 */

import { findRanges, termKey, type Matcher } from '@/lib/highlight'

interface HastNode {
  type: string
  tagName?: string
  value?: string
  properties?: Record<string, unknown>
  children?: HastNode[]
}

const SKIP = new Set(['code', 'pre', 'a', 'mark', 'script', 'style'])

/** 한 섹션에 새로 긋는 밑줄의 상한(docs/spec/03-learning.md). */
const MAX_FRESH = 12

function wrap(node: HastNode, matchers: Matcher[], seen: Set<string>): void {
  if (!node.children) return
  const next: HastNode[] = []
  for (const child of node.children) {
    if (child.type === 'text' && child.value) {
      const ranges = findRanges(child.value, matchers)
      let offset = 0
      for (const { start, end, term } of ranges) {
        if (start > offset) next.push({ type: 'text', value: child.value.slice(offset, start) })
        // 처음 나온 곳만 밑줄. 반복까지 다 그으면 눈이 끌려 읽기 어렵다.
        const key = termKey(term.term)
        const repeat = seen.has(key) || seen.size >= MAX_FRESH
        if (!repeat) seen.add(key)
        next.push({
          type: 'element',
          tagName: 'mark',
          properties: repeat ? { dataTerm: key, dataRepeat: 'true' } : { dataTerm: key },
          children: [{ type: 'text', value: child.value.slice(start, end) }],
        })
        offset = end
      }
      if (offset === 0) next.push(child)
      else if (offset < child.value.length) {
        next.push({ type: 'text', value: child.value.slice(offset) })
      }
    } else {
      if (!(child.tagName && SKIP.has(child.tagName))) wrap(child, matchers, seen)
      next.push(child)
    }
  }
  node.children = next
}

export function rehypeTerms(options: { matchers: Matcher[] }) {
  return (tree: HastNode): void => {
    if (options.matchers.length > 0) wrap(tree, options.matchers, new Set())
  }
}

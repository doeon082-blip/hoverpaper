/** 본문의 [3], [1, 4] 같은 인용 번호를 눌러 볼 수 있게 <cite>로 감싼다. */

interface HastNode {
  type: string
  tagName?: string
  value?: string
  properties?: Record<string, unknown>
  children?: HastNode[]
}

const SKIP = new Set(['code', 'pre', 'a', 'cite', 'script', 'style'])
const GROUP = /\[(\d{1,3}(?:\s*,\s*\d{1,3})*)\]/g

function split(value: string, count: number): HastNode[] | null {
  const parts: HastNode[] = []
  let offset = 0
  for (const group of value.matchAll(GROUP)) {
    for (const found of group[1].matchAll(/\d+/g)) {
      const n = Number(found[0])
      if (n < 1 || n > count) continue // 참고문헌에 없는 번호는 글자 그대로.
      const start = group.index + 1 + found.index
      if (start > offset) parts.push({ type: 'text', value: value.slice(offset, start) })
      parts.push({
        type: 'element',
        tagName: 'cite',
        properties: { dataRef: String(n) },
        children: [{ type: 'text', value: found[0] }],
      })
      offset = start + found[0].length
    }
  }
  if (offset === 0) return null
  if (offset < value.length) parts.push({ type: 'text', value: value.slice(offset) })
  return parts
}

function wrap(node: HastNode, count: number): void {
  if (!node.children) return
  node.children = node.children.flatMap((child) => {
    if (child.type === 'text' && child.value) return split(child.value, count) ?? [child]
    if (!(child.tagName && SKIP.has(child.tagName))) wrap(child, count)
    return [child]
  })
}

export function rehypeRefs(options: { count: number }) {
  return (tree: HastNode): void => {
    if (options.count > 0) wrap(tree, options.count)
  }
}

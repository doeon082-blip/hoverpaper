/** 화면에 그려진 글에서 인용문 자리를 찾는다. 노드 경계를 넘고 공백 차이를 무시한다. */

export function findTextRange(root: Node, quote: string): Range | null {
  const wanted = quote.replace(/\s+/g, ' ').trim()
  if (!wanted) return null
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let text = ''
  const positions: { node: Text; offset: number }[] = []
  let space = false
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    for (let offset = 0; offset < node.data.length; offset++) {
      const isSpace = /\s/.test(node.data[offset])
      if (isSpace && space) continue
      space = isSpace
      text += isSpace ? ' ' : node.data[offset]
      positions.push({ node, offset })
    }
  }
  const start = text.indexOf(wanted)
  if (start < 0) return null
  const first = positions[start]
  const last = positions[start + wanted.length - 1]
  const range = document.createRange()
  range.setStart(first.node, first.offset)
  range.setEnd(last.node, last.offset + 1)
  return range
}

interface HighlightRegistry {
  set: (name: string, value: unknown) => void
  delete: (name: string) => void
}

/** CSS Custom Highlight API로 칠한다(DOM을 바꾸지 않음). 지원하지 않으면 아무것도 안 한다. */
export function paintRanges(name: string, ranges: Range[]): () => void {
  const registry = (globalThis.CSS as unknown as { highlights?: HighlightRegistry } | undefined)
    ?.highlights
  const Highlight = (globalThis as unknown as { Highlight?: new (...r: Range[]) => unknown })
    .Highlight
  if (!registry || !Highlight || ranges.length === 0) return () => {}
  registry.set(name, new Highlight(...ranges))
  return () => registry.delete(name)
}

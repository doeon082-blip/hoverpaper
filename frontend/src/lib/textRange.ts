/** 화면에 그려진 글에서 인용문 자리를 찾는다. 노드 경계를 넘고 공백 차이를 무시한다. */

/** 모델이 베낄 때 바뀌기 쉬운 것(따옴표 모양, 대소문자)을 맞춘다. 글자 수는 그대로. */
export function fold(text: string): string {
  // 'İ'만은 소문자로 바꾸면 두 글자가 되어 뒤의 자리가 모두 밀린다.
  return text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/İ/g, 'I').toLowerCase()
}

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
  let start = text.indexOf(wanted)
  let length = wanted.length
  if (start < 0) {
    const loose = fold(wanted).replace(/[\s.]+$/, '')
    // 문장 전체를 따옴표로 감싸 보낸 경우도 있어 벗겨서 한 번 더.
    for (const needle of [loose, loose.replace(/^["'\s]+|["'\s.]+$/g, '')]) {
      start = needle ? fold(text).indexOf(needle) : -1
      length = needle.length
      if (start >= 0) break
    }
  }
  if (start < 0) return null
  const first = positions[start]
  const last = positions[start + length - 1]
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

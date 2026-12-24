/** 섹션 본문(마크다운·수식)과 용어 밑줄, 형광펜. 분석 중이면 흐린 줄을 함께 보여 준다. */

import { memo, useEffect, useMemo, useRef, useState } from 'react'
import Markdown, { type Components, type Options } from 'react-markdown'
import rehypeSanitize from 'rehype-sanitize'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'

import { Skeleton } from '@/components/ui/skeleton'
import { typicalSeconds } from '@/hooks/useAnalysis'
import { compileTerms, stateKey, termKey } from '@/lib/highlight'
import { HIGHLIGHT_COLORS } from '@/lib/labels'
import { rehypeRefs } from '@/lib/reader/rehypeRefs'
import { rehypeTerms } from '@/lib/reader/rehypeTerms'
import type { TextMark } from '@/lib/reader/textMarks'
import { findTextRange, paintRanges } from '@/lib/reader/textRange'
import type { KnowState, Term } from '@/lib/types'

import type { TermActions } from './TermCard'
import { TermMark } from './TermMark'

type Plugin = NonNullable<Options['rehypePlugins']>[number]

interface Props {
  markdown: string
  terms: Term[]
  hidden: ReadonlySet<string>
  states: ReadonlyMap<string, KnowState>
  highlights: TextMark[]
  actions: TermActions
  touch: boolean
  analyzing: boolean
  allUnderlines: boolean
  onSelect: (term: Term) => void
  /** 참고문헌 개수. 0이면 인용 번호를 누를 수 없다. */
  references?: number
  onReference?: (n: number) => void
}

/** 진행 표시: 가짜 퍼센트 대신 지난 시간. 읽기는 그대로 할 수 있다. */
function Analyzing() {
  const [seconds, setSeconds] = useState(0)
  const [usual] = useState(typicalSeconds)
  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <div className="mb-4 space-y-2" role="status" aria-label="분석 중">
      <p className="text-sm text-muted-foreground">
        모델이 용어와 근거를 찾는 중이에요 · {seconds}초
        {usual ? ` (보통 ${usual}초쯤)` : ''} · 읽기는 계속할 수 있어요
      </p>
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-11/12" />
      <Skeleton className="h-3 w-4/5" />
    </div>
  )
}

export const SectionView = memo(function SectionView(props: Props) {
  const { markdown, terms, hidden, states, highlights, actions, touch, analyzing, onSelect } =
    props
  const { allUnderlines, references = 0, onReference } = props
  const container = useRef<HTMLDivElement>(null)
  const hasMath = markdown.includes('$')
  const [katex, setKatex] = useState<Plugin | null>(null)

  useEffect(() => {
    if (!hasMath || katex) return
    void import('@/lib/reader/math').then((m) => setKatex(() => m.rehypeKatex))
  }, [hasMath, katex])

  const matchers = useMemo(() => compileTerms(terms, hidden), [terms, hidden])
  const byKey = useMemo(() => new Map(terms.map((t) => [termKey(t.term), t])), [terms])

  const plugins = useMemo(() => {
    const list: Plugin[] = [
      rehypeSanitize,
      [rehypeTerms, { matchers }],
      [rehypeRefs, { count: references }],
    ]
    if (katex) list.push(katex)
    return list
  }, [matchers, katex, references])

  const components = useMemo<Components>(
    () => ({
      cite: ({ children, ...rest }) => {
        const n = Number((rest as Record<string, unknown>)['data-ref'])
        if (!n) return <cite>{children}</cite>
        return (
          <span
            role="button"
            tabIndex={0}
            aria-label={`참고문헌 ${n}`}
            className="cursor-pointer text-primary underline"
            onClick={() => onReference?.(n)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return
              event.preventDefault()
              onReference?.(n)
            }}
          >
            {children}
          </span>
        )
      },
      mark: ({ children, ...rest }) => {
        const data = rest as Record<string, unknown>
        const key = String(data['data-term'] ?? '')
        const term = byKey.get(key)
        const repeat = !allUnderlines && data['data-repeat'] !== undefined
        // 터치에서는 안 보이는 낱말을 잘못 눌러 시트가 뜨지 않게 반복은 그냥 글자로 둔다.
        if (!term || (repeat && touch)) return <>{children}</>
        return (
          <TermMark
            repeat={repeat}
            term={term}
            state={states.get(stateKey(term))}
            actions={actions}
            touch={touch}
            onSelect={onSelect}
          >
            {children}
          </TermMark>
        )
      },
    }),
    [byKey, states, actions, touch, onSelect, allUnderlines, onReference],
  )

  useEffect(() => {
    const root = container.current
    if (!root) return
    const cleanups = HIGHLIGHT_COLORS.map((color) => {
      const ranges = highlights
        .filter((h) => h.color === color)
        .map((h) => findTextRange(root, h.quote, h.start))
        .filter((r): r is Range => r !== null)
      return paintRanges(`hp-${color}`, ranges)
    })
    return () => cleanups.forEach((cleanup) => cleanup())
  }, [highlights, markdown, plugins, components])

  return (
    <div className="relative">
      {analyzing && <Analyzing />}
      <div ref={container} className="hp-prose" data-prose>
        <Markdown
          remarkPlugins={[remarkGfm, remarkMath]}
          rehypePlugins={plugins}
          components={components}
        >
          {markdown}
        </Markdown>
      </div>
    </div>
  )
})

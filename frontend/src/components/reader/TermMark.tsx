/** 본문의 밑줄 하나. 마우스는 올리면 카드·누르면 고정, 터치는 눌러서 아래 시트. */

import { useState, type ReactNode } from 'react'

import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card'
import type { KnowState, Term } from '@/lib/types'

import { TermCard, type TermActions } from './TermCard'

function markClass(term: Term, state: KnowState | undefined, repeat: boolean): string {
  const base = 'hp-term cursor-pointer rounded-sm bg-transparent text-inherit'
  const line = term.kind === 'english' ? 'hp-english' : 'hp-technical'
  return `${base} ${line}${state === 'fuzzy' ? ' hp-fuzzy' : ''}${repeat ? ' hp-repeat' : ''}`
}

interface Props {
  term: Term
  state: KnowState | undefined
  actions: TermActions
  touch: boolean
  /** 섹션에서 두 번째 뒤로 나온 곳: 밑줄 없이, 마우스를 올리면 보인다. */
  repeat?: boolean
  onSelect: (term: Term) => void
  children: ReactNode
}

export function TermMark({ term, state, actions, touch, repeat, onSelect, children }: Props) {
  const [hover, setHover] = useState(false)
  const [pinned, setPinned] = useState(false)
  const activate = () => {
    onSelect(term)
    if (!touch) setPinned((p) => !p)
  }
  const mark = (
    <mark
      className={markClass(term, state, Boolean(repeat))}
      // 키보드와 화면 낭독기는 처음 나온 곳 하나로 충분하다.
      role={repeat ? undefined : 'button'}
      tabIndex={repeat ? undefined : 0}
      aria-label={repeat ? undefined : `${term.term} 설명 열기`}
      onClick={activate}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          activate()
        }
      }}
    >
      {children}
    </mark>
  )
  if (touch) return mark
  const close = () => {
    setPinned(false)
    setHover(false)
  }
  return (
    <HoverCard open={hover || pinned} onOpenChange={setHover} openDelay={400} closeDelay={300}>
      <HoverCardTrigger asChild>{mark}</HoverCardTrigger>
      <HoverCardContent
        className="w-80 max-w-[calc(100vw-2rem)]"
        onEscapeKeyDown={close}
        onPointerDownOutside={close}
      >
        <TermCard term={term} state={state} actions={actions} onClose={close} />
      </HoverCardContent>
    </HoverCard>
  )
}

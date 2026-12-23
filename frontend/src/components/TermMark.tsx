/** 본문의 밑줄 하나. 마우스는 올리면 카드·누르면 고정, 터치는 눌러서 아래 시트. */

import { useState, type ReactNode } from 'react'

import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card'
import type { KnowState, Term } from '@/lib/types'

import { TermCard, type TermActions } from './TermCard'

export function markClass(term: Term, state: KnowState | undefined): string {
  const base = 'hp-term cursor-pointer rounded-sm bg-transparent text-inherit'
  const line = term.kind === 'english' ? 'hp-english' : 'hp-technical'
  return `${base} ${line}${state === 'fuzzy' ? ' hp-fuzzy' : ''}`
}

interface Props {
  term: Term
  state: KnowState | undefined
  actions: TermActions
  touch: boolean
  onSelect: (term: Term) => void
  children: ReactNode
}

export function TermMark({ term, state, actions, touch, onSelect, children }: Props) {
  const [hover, setHover] = useState(false)
  const [pinned, setPinned] = useState(false)
  const activate = () => {
    onSelect(term)
    if (!touch) setPinned((p) => !p)
  }
  const mark = (
    <mark
      className={markClass(term, state)}
      role="button"
      tabIndex={0}
      aria-label={`${term.term} 설명 열기`}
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
    <HoverCard open={hover || pinned} onOpenChange={setHover} openDelay={150} closeDelay={150}>
      <HoverCardTrigger asChild>{mark}</HoverCardTrigger>
      <HoverCardContent
        className="w-80 max-w-[calc(100vw-2rem)]"
        onEscapeKeyDown={close}
        onPointerDownOutside={close}
      >
        <TermCard term={term} state={state} actions={actions} />
      </HoverCardContent>
    </HoverCard>
  )
}

/** 단축키: J/K 섹션, 1/2/3 상태, H 형광펜, P 펜, Ctrl/Cmd+Z 취소, Ctrl/Cmd+Shift+Z 다시. */

import { useEffect, useRef } from 'react'

export interface Shortcuts {
  next?: () => void
  previous?: () => void
  known?: () => void
  fuzzy?: () => void
  unknown?: () => void
  highlight?: () => void
  pen?: () => void
  undo?: () => void
  redo?: () => void
}

const KEYS: Record<string, keyof Shortcuts> = {
  j: 'next',
  k: 'previous',
  '1': 'known',
  '2': 'fuzzy',
  '3': 'unknown',
  h: 'highlight',
  p: 'pen',
}

export function shortcutFor(event: KeyboardEvent): keyof Shortcuts | null {
  const target = event.target as HTMLElement | null
  const typing = 'input, textarea, select, [contenteditable="true"]'
  // 대상이 window인 이벤트에는 closest가 없다.
  if (target instanceof Element && target.closest(typing)) return null
  // 한글 자판에서도 같은 키가 먹게 code를 본다.
  const key = event.code.startsWith('Key')
    ? event.code.slice(3).toLowerCase()
    : event.key.toLowerCase()
  if (event.metaKey || event.ctrlKey) {
    if (key !== 'z') return null
    return event.shiftKey ? 'redo' : 'undo'
  }
  if (event.altKey) return null
  return KEYS[key] ?? null
}

export function useShortcuts(shortcuts: Shortcuts): void {
  const latest = useRef(shortcuts)
  useEffect(() => {
    latest.current = shortcuts
  })
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const name = shortcutFor(event)
      const action = name ? latest.current[name] : undefined
      if (!action) return
      event.preventDefault()
      action()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

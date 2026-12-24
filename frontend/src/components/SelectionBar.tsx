/** 글을 고르면 바로 옆에 뜨는 색 버튼(폰 모델을 쓸 때는 '뜻 보기'도). */

import { useEffect, useState, type RefObject } from 'react'

import { COLOR_LABEL, COLOR_VALUE, HIGHLIGHT_COLORS, type HighlightColor } from '@/lib/labels'
import { selectableWord } from '@/lib/phone/prompt'

interface Props {
  /** 이 안에서 고른 글만 칠한다. */
  root: RefObject<HTMLElement | null>
  touch: boolean
  onPick: (color: HighlightColor) => void
  /** 맥이 없을 때 고른 낱말의 뜻(폰 모델). paragraph는 낱말이 든 문단. */
  onDefine?: (word: string, paragraph: string) => void
}

export function SelectionBar({ root, touch, onPick, onDefine }: Props) {
  const [at, setAt] = useState<{ top: number; left: number } | null>(null)
  const [word, setWord] = useState<{ text: string; paragraph: string } | null>(null)

  useEffect(() => {
    const update = () => {
      const selection = window.getSelection()
      if (!selection?.toString().trim() || selection.rangeCount === 0) return setAt(null)
      const range = selection.getRangeAt(0)
      if (!root.current?.contains(range.commonAncestorContainer)) return setAt(null)
      const rect = range.getBoundingClientRect?.() ?? { top: 0, bottom: 0, left: 0, width: 0 }
      // 터치 기기는 복사 메뉴가 고른 글 위에 뜨므로 아래에 둔다.
      const top = touch ? rect.bottom + 12 : rect.top - 52
      const center = rect.left + rect.width / 2
      const text = selectableWord(selection.toString())
      const paragraph = range.startContainer.parentElement?.closest('p, li, td, blockquote')
      setWord(text ? { text, paragraph: paragraph?.textContent ?? text } : null)
      setAt({
        top: Math.max(8, Math.min(top, window.innerHeight - 56)),
        left: Math.max(130, Math.min(center, window.innerWidth - 130)),
      })
    }
    document.addEventListener('selectionchange', update)
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', update)
    return () => {
      document.removeEventListener('selectionchange', update)
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
    }
  }, [root, touch])

  if (!at) return null
  return (
    <div
      role="toolbar"
      aria-label="고른 글 칠하기"
      className="fixed z-40 flex -translate-x-1/2 items-center rounded-full border bg-popover px-1 shadow-md"
      style={at}
      // 누르는 순간 선택이 풀리지 않게 기본 동작을 막는다.
      onPointerDown={(event) => event.preventDefault()}
      onMouseDown={(event) => event.preventDefault()}
    >
      {HIGHLIGHT_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          aria-label={`${COLOR_LABEL[color]} 형광펜`}
          className="flex size-11 items-center justify-center"
          onClick={() => {
            onPick(color)
            setAt(null)
          }}
        >
          <span className="size-6 rounded-full" style={{ backgroundColor: COLOR_VALUE[color] }} />
        </button>
      ))}
      {onDefine && word && (
        <button
          type="button"
          className="min-h-11 px-3 text-sm font-medium"
          onClick={() => {
            onDefine(word.text, word.paragraph)
            setAt(null)
          }}
        >
          뜻 보기
        </button>
      )}
    </div>
  )
}

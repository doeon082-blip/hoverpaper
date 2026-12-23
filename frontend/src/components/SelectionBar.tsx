/** 글을 고르면 바로 옆에 뜨는 색 버튼. 위쪽 도구까지 스크롤하지 않아도 칠할 수 있게. */

import { useEffect, useState, type RefObject } from 'react'

import { COLOR_LABEL, COLOR_VALUE, HIGHLIGHT_COLORS, type HighlightColor } from '@/lib/labels'

interface Props {
  /** 이 안에서 고른 글만 칠한다. */
  root: RefObject<HTMLElement | null>
  touch: boolean
  onPick: (color: HighlightColor) => void
}

export function SelectionBar({ root, touch, onPick }: Props) {
  const [at, setAt] = useState<{ top: number; left: number } | null>(null)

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
      setAt({
        top: Math.max(8, Math.min(top, window.innerHeight - 56)),
        left: Math.max(96, Math.min(center, window.innerWidth - 96)),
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
    </div>
  )
}

/** 글을 고르거나 칠한 곳을 누르면 뜨는 색 버튼과 '지우기'(폰 모델을 쓸 때는 '뜻 보기'도). */

import { useEffect, useRef, useState, type RefObject } from 'react'

import { COLOR_LABEL, COLOR_VALUE, HIGHLIGHT_COLORS, type HighlightColor } from '@/lib/labels'
import { selectableWord } from '@/lib/phone/prompt'
import { flatten } from '@/lib/reader/textRange'

interface Props {
  /** 이 안에서 고른 글만 칠한다. */
  root: RefObject<HTMLElement | null>
  touch: boolean
  onPick: (color: HighlightColor) => void
  /** 고른 범위·누른 자리에 이미 칠한 형광펜을 찾는다. */
  marks?: {
    inRange: (range: Range) => string[]
    atPoint: (x: number, y: number) => { ids: string[]; rect: DOMRect } | null
  }
  onRecolor?: (ids: string[], color: HighlightColor) => void
  onErase?: (ids: string[]) => void
  /** 맥이 없을 때 고른 낱말의 뜻(폰 모델). paragraph는 낱말이 든 문단. */
  onDefine?: (word: string, paragraph: string) => void
}

/** 바를 둘 자리. 터치 기기는 복사 메뉴가 고른 글 위에 뜨므로 아래에 둔다. */
function placeAt(
  rect: { top: number; bottom: number; left: number; width: number },
  touch: boolean,
): { top: number; left: number } {
  // 색이 두 줄이라 높이가 있다. 위에 자리가 없으면 아래에 둔다.
  const height = 100
  const top = touch || rect.top < height + 8 ? rect.bottom + 12 : rect.top - height
  // 버튼이 다 있을 때의 반 너비. 화면 밖으로 나가지 않게.
  const half = 160
  return {
    top: Math.max(8, Math.min(top, window.innerHeight - height)),
    left: Math.max(half, Math.min(rect.left + rect.width / 2, window.innerWidth - half)),
  }
}

export function SelectionBar({ root, touch, onPick, marks, onRecolor, onErase, onDefine }: Props) {
  const [at, setAt] = useState<{ top: number; left: number } | null>(null)
  const [word, setWord] = useState<{ text: string; paragraph: string } | null>(null)
  const [ids, setIds] = useState<string[]>([])
  // 칠한 곳을 눌러 연 바는 고른 글이 없어도 남는다.
  const tapped = useRef(false)

  useEffect(() => {
    const close = () => {
      tapped.current = false
      setAt(null)
    }
    const update = () => {
      const selection = window.getSelection()
      if (!selection?.toString().trim() || selection.rangeCount === 0) {
        if (!tapped.current) setAt(null)
        return
      }
      const range = selection.getRangeAt(0)
      if (!root.current?.contains(range.commonAncestorContainer)) return close()
      tapped.current = false
      const rect = range.getBoundingClientRect?.() ?? { top: 0, bottom: 0, left: 0, width: 0 }
      const text = selectableWord(selection.toString())
      const paragraph = range.startContainer.parentElement?.closest('p, li, td, blockquote')
      // textContent는 숨은 수식 글자까지 이어 붙여 폰 모델이 깨진 문장을 받는다.
      setWord(text ? { text, paragraph: paragraph ? flatten(paragraph).text : text } : null)
      setIds(marks?.inRange(range) ?? [])
      setAt(placeAt(rect, touch))
    }
    const click = (event: MouseEvent) => {
      // 낱말·링크·버튼은 제 할 일이 있고, 끌어 고른 것은 selectionchange가 맡는다.
      const target = event.target as Element
      if (target.closest('[data-selection-bar], button, a, summary, textarea, [role="button"]')) return
      if (window.getSelection()?.toString().trim()) return
      const hit = marks?.atPoint(event.clientX, event.clientY)
      if (!hit) return
      tapped.current = true
      setIds(hit.ids)
      setWord(null)
      setAt(placeAt(hit.rect, touch))
    }
    // 눌러 연 바는 다른 곳을 누르거나, 밀거나, Esc를 누르면 닫는다.
    const outside = (event: Event) => {
      if (!tapped.current) return
      if (!(event.target as Element).closest?.('[data-selection-bar]')) close()
    }
    const moved = () => (tapped.current ? close() : update())
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && tapped.current) close()
    }
    const element = root.current
    element?.addEventListener('click', click)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    document.addEventListener('selectionchange', update)
    window.addEventListener('scroll', moved, true)
    window.addEventListener('resize', moved)
    return () => {
      element?.removeEventListener('click', click)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', key)
      document.removeEventListener('selectionchange', update)
      window.removeEventListener('scroll', moved, true)
      window.removeEventListener('resize', moved)
    }
  }, [root, touch, marks])

  const done = () => {
    tapped.current = false
    setAt(null)
  }

  if (!at) return null
  return (
    <div
      role="toolbar"
      aria-label="고른 글 칠하기"
      data-selection-bar
      className="fixed z-40 flex -translate-x-1/2 items-center rounded-2xl border bg-popover px-1 shadow-md"
      style={at}
      // 누르는 순간 선택이 풀리지 않게 기본 동작을 막는다.
      onPointerDown={(event) => event.preventDefault()}
      onMouseDown={(event) => event.preventDefault()}
    >
      <div className="grid grid-cols-4">
        {HIGHLIGHT_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            aria-label={`${COLOR_LABEL[color]} 형광펜`}
            className="flex size-11 items-center justify-center"
            onClick={() => {
              if (tapped.current) onRecolor?.(ids, color)
              else onPick(color)
              done()
            }}
          >
            <span className="size-6 rounded-full" style={{ backgroundColor: COLOR_VALUE[color] }} />
          </button>
        ))}
      </div>
      {onErase && ids.length > 0 && (
        <button
          type="button"
          className="min-h-11 px-3 text-sm font-medium"
          onClick={() => {
            onErase(ids)
            window.getSelection()?.removeAllRanges()
            done()
          }}
        >
          지우기
        </button>
      )}
      {onDefine && word && (
        <button
          type="button"
          className="min-h-11 px-3 text-sm font-medium"
          onClick={() => {
            onDefine(word.text, word.paragraph)
            done()
          }}
        >
          뜻 보기
        </button>
      )}
    </div>
  )
}

/** 내가 남긴 표시를 한곳에서: 누르면 그 자리로, 지우기, 마크다운 복사. */

import { useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { copyText } from '@/lib/clipboard'
import { COLOR_LABEL, COLOR_VALUE, HIGHLIGHT_COLORS, type HighlightColor } from '@/lib/labels'
import { marksToMarkdown, type Mark } from '@/lib/reader/marks'

interface Props {
  title: string
  marks: Mark[]
  onOpen: (mark: Mark) => void
  onRemove: (mark: Mark) => void
}

export function MyMarks({ title, marks, onOpen, onRemove }: Props) {
  const [only, setOnly] = useState<HighlightColor | null>(null)
  if (marks.length === 0) return null
  // 색을 뜻처럼 쓰는 사람을 위해: 쓴 색만 개수와 함께 골라 볼 수 있다.
  const used = HIGHLIGHT_COLORS.map((color) => ({
    color,
    count: marks.filter((mark) => mark.color === color).length,
  })).filter((item) => item.count > 0)
  const picked = used.some((item) => item.color === only) ? only : null
  const shown = picked ? marks.filter((mark) => mark.color === picked) : marks
  const copy = async () => {
    const done = await copyText(marksToMarkdown(title, shown))
    toast(done ? '표시를 복사했어요. 노션에 붙여넣으세요.' : '복사하지 못했어요. 다시 눌러 주세요.')
  }
  return (
    <details className="rounded-xl border p-2 text-sm">
      <summary className="flex min-h-9 cursor-pointer items-center font-medium">
        내 표시 {marks.length}개
      </summary>
      {used.length > 1 && (
        <div role="group" aria-label="색으로 골라 보기" className="flex flex-wrap gap-1 pb-2">
          <Button
            variant={picked === null ? 'default' : 'outline'}
            size="sm"
            aria-pressed={picked === null}
            onClick={() => setOnly(null)}
          >
            전체 {marks.length}
          </Button>
          {used.map(({ color, count }) => (
            <Button
              key={color}
              variant={picked === color ? 'default' : 'outline'}
              size="sm"
              aria-pressed={picked === color}
              onClick={() => setOnly(color)}
            >
              <span
                aria-hidden
                className="size-2.5 rounded-full"
                style={{ backgroundColor: COLOR_VALUE[color] }}
              />
              {COLOR_LABEL[color]} {count}
            </Button>
          ))}
        </div>
      )}
      <ul className="space-y-1">
        {shown.map((mark) => {
          const short = mark.text.slice(0, 30)
          const color = mark.color as HighlightColor | null
          return (
            <li key={mark.id} className="flex items-start gap-1">
              <button
                type="button"
                className="min-h-11 min-w-0 flex-1 rounded-md px-2 py-1 text-left hover:bg-muted"
                aria-label={`${mark.label} '${short}'(${mark.where})으로 가기`}
                onClick={() => onOpen(mark)}
              >
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  {color && COLOR_VALUE[color] && (
                    <span
                      aria-hidden
                      className="size-2.5 rounded-full"
                      style={{ backgroundColor: COLOR_VALUE[color] }}
                    />
                  )}
                  {color && COLOR_LABEL[color]} {mark.label} · {mark.where}
                </span>
                <span className="line-clamp-2">{mark.text}</span>
              </button>
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                aria-label={`${mark.label} '${short}' 지우기`}
                onClick={() => onRemove(mark)}
              >
                지우기
              </Button>
            </li>
          )
        })}
      </ul>
      <Button variant="outline" size="sm" className="mt-2" onClick={() => void copy()}>
        {picked ? '고른 색만 복사' : '모두 복사'}
      </Button>
    </details>
  )
}

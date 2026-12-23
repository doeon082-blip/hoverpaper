/** 리더 위쪽 도구: 테마, 글자 크기, 밑줄 종류. 원본 PDF에서는 필기 도구도. */

import { Button } from '@/components/ui/button'
import { Toggle } from '@/components/ui/toggle'
import { COLOR_LABEL, COLOR_VALUE, HIGHLIGHT_COLORS, type HighlightColor } from '@/lib/labels'
import { updateSettings, useSettings, type LocalSettings } from '@/lib/settings'
import { TOOL_LABEL, type Tool } from '@/pdf/tools'

const NEXT_MODE: Record<LocalSettings['readingMode'], LocalSettings['readingMode']> = {
  system: 'light',
  light: 'sepia',
  sepia: 'dark',
  dark: 'light',
}
const MODE_LABEL = { system: '시스템', light: '밝게', sepia: '세피아', dark: '어둡게' }
const NEXT_HIGHLIGHT: Record<LocalSettings['highlight'], LocalSettings['highlight']> = {
  both: 'term',
  term: 'english',
  english: 'off',
  off: 'both',
}
const HIGHLIGHT_LABEL = { both: '밑줄: 전체', term: '밑줄: 용어', english: '밑줄: 영어', off: '밑줄: 끔' }

export interface ToolbarProps {
  pdf: boolean
  tool: Tool
  onTool: (tool: Tool) => void
  color: HighlightColor
  onColor: (color: HighlightColor) => void
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
}

export function ReaderToolbar(props: ToolbarProps) {
  const settings = useSettings()
  const step = (delta: number) =>
    updateSettings({
      fontScale: Math.min(1.5, Math.max(0.85, Number((settings.fontScale + delta).toFixed(2)))),
    })
  return (
    <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="읽기 도구">
      {/* 좁은 화면에서는 설정의 '읽기 모드'로 바꾼다(본문이 위에서 시작하게). */}
      <Button
        variant="outline"
        size="sm"
        className="hidden sm:inline-flex"
        onClick={() => updateSettings({ readingMode: NEXT_MODE[settings.readingMode] })}
      >
        테마: {MODE_LABEL[settings.readingMode]}
      </Button>
      {!props.pdf && (
        <>
          <Button variant="outline" size="sm" aria-label="글자 작게" onClick={() => step(-0.1)}>
            가−
          </Button>
          <Button variant="outline" size="sm" aria-label="글자 크게" onClick={() => step(0.1)}>
            가+
          </Button>
        </>
      )}
      <Button
        variant="outline"
        size="sm"
        onClick={() => updateSettings({ highlight: NEXT_HIGHLIGHT[settings.highlight] })}
      >
        {HIGHLIGHT_LABEL[settings.highlight]}
      </Button>
      {/* 본문에서는 글을 고르면 색 버튼이 옆에 뜬다. 필기 도구와 색은 원본 PDF에서만. */}
      {props.pdf &&
        (Object.keys(TOOL_LABEL) as Tool[]).map((tool) => (
          <Toggle
            key={tool}
            size="sm"
            pressed={props.tool === tool}
            onPressedChange={() => props.onTool(tool)}
          >
            {TOOL_LABEL[tool]}
          </Toggle>
        ))}
      {props.pdf && (props.tool === 'highlight' || props.tool === 'pen') && (
        // 색 네 개는 줄이 바뀌어도 함께 다닌다.
        <div className="flex" role="group" aria-label="색">
          {HIGHLIGHT_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={`${COLOR_LABEL[color]} 색`}
              aria-pressed={props.color === color}
              className="flex size-9 items-center justify-center"
              onClick={() => props.onColor(color)}
            >
              <span
                className={`size-5 rounded-full ${props.color === color ? 'ring-2 ring-foreground ring-offset-2' : ''}`}
                style={{ backgroundColor: COLOR_VALUE[color] }}
              />
            </button>
          ))}
        </div>
      )}
      {/* 되돌릴 것이 있을 때만 보여 줄을 아낀다. */}
      {(props.canUndo || props.canRedo) && (
        <div className="flex gap-1">
          <Button variant="ghost" size="sm" disabled={!props.canUndo} onClick={props.onUndo}>
            취소
          </Button>
          <Button variant="ghost" size="sm" disabled={!props.canRedo} onClick={props.onRedo}>
            다시
          </Button>
        </div>
      )}
    </div>
  )
}

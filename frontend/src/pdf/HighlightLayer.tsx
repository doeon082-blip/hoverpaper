/** 형광펜 사각형과 용어 밑줄, 메모 표시. 좌표는 페이지 비율이라 크기가 바뀌어도 같은 자리. */

import { stateKey } from '@/lib/highlight'
import { COLOR_VALUE, type HighlightColor } from '@/lib/labels'
import type { Annotation, KnowState, NoteGeometry, Rect, Term } from '@/lib/types'

export interface TermSpot {
  rect: Rect
  term: Term
  key: string
  /** 이 쪽에서 두 번째 뒤로 나온 곳. */
  repeat: boolean
}

const percent = ([x0, y0, x1, y1]: Rect) => ({
  left: `${x0 * 100}%`,
  top: `${y0 * 100}%`,
  width: `${(x1 - x0) * 100}%`,
  height: `${(y1 - y0) * 100}%`,
})

export function HighlightLayer({
  annotations,
  spots,
  states,
  onSpot,
  onNote,
  through = false,
}: {
  annotations: Annotation[]
  spots: TermSpot[]
  states: ReadonlyMap<string, KnowState>
  onSpot: (term: Term) => void
  onNote: (annotation: Annotation) => void
  /** 형광펜 도구일 때: 밑줄 낱말 위에서도 끌어 고를 수 있게 누름을 통과시킨다. */
  through?: boolean
}) {
  return (
    <div className="pointer-events-none absolute inset-0 z-[5]">
      {annotations
        .filter((a) => a.kind === 'highlight' && Array.isArray(a.geometry))
        .flatMap((a) =>
          (a.geometry as Rect[]).map((rect, i) => (
            <div
              key={`${a.id}-${i}`}
              data-testid="highlight"
              className="absolute mix-blend-multiply"
              style={{
                ...percent(rect),
                backgroundColor: COLOR_VALUE[a.color as HighlightColor] ?? COLOR_VALUE.yellow,
                opacity: 0.4,
              }}
            />
          )),
        )}
      {spots.map((spot, i) => (
        <button
          key={`${spot.key}-${i}`}
          type="button"
          aria-label={`${spot.term.term} 설명 열기`}
          tabIndex={spot.repeat ? -1 : 0}
          className={`${through ? 'pointer-events-none' : 'pointer-events-auto'} absolute hp-spot ${
            spot.term.kind === 'english' ? 'hp-english' : 'hp-technical'
          }${states.get(stateKey(spot.term)) === 'fuzzy' ? ' hp-spot-fuzzy' : ''}${
            spot.repeat ? ' hp-spot-repeat' : ''
          }`}
          style={percent(spot.rect)}
          onClick={() => onSpot(spot.term)}
        />
      ))}
      {annotations
        .filter((a) => a.kind === 'note')
        .map((a) => {
          const note = a.geometry as NoteGeometry
          return (
            <button
              key={a.id}
              type="button"
              aria-label={`메모: ${note.text}`}
              title={note.text}
              className="pointer-events-auto absolute flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-amber-300 text-lg text-black shadow"
              style={{ left: `${note.x * 100}%`, top: `${note.y * 100}%` }}
              onClick={() => onNote(a)}
            >
              ✎
            </button>
          )
        })}
    </div>
  )
}

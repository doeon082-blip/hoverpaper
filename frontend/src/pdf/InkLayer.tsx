/** 펜 획·지우개·메모 자리. 펜 모드에서는 손가락(touch)은 그리지 않고 화면만 민다(손바닥 무시). */

import { useRef, useState, type PointerEvent } from 'react'

import { COLOR_VALUE, type HighlightColor } from '@/lib/labels'
import type { Annotation, NoteGeometry, StrokePoint } from '@/lib/types'

import { hitsNote, hitsRect, hitsStroke, toPagePoint, toStrokePoint } from './coords'
import { strokePath } from './path'
import type { Tool } from './tools'

interface Props {
  width: number
  height: number
  tool: Tool
  color: HighlightColor
  annotations: Annotation[]
  onStroke: (points: StrokePoint[]) => void
  onErase: (annotation: Annotation) => void
  onNote: (x: number, y: number) => void
  onOpenNote: (annotation: Annotation) => void
}

export function InkLayer(props: Props) {
  const { width, height, tool, color, annotations, onStroke, onErase, onNote, onOpenNote } = props
  const [draft, setDraft] = useState<StrokePoint[]>([])
  const points = useRef<StrokePoint[]>([])
  const drawing = useRef<number | null>(null)
  const panning = useRef<{ id: number; y: number } | null>(null)
  const active = tool === 'pen' || tool === 'eraser' || tool === 'note'

  const noteAt = (point: [number, number]) =>
    annotations.find(
      (a) => a.kind === 'note' && hitsNote(point, a.geometry as NoteGeometry, width, height),
    )

  const erase = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const point = toPagePoint(event.clientX, event.clientY, box)
    const note = noteAt(point)
    if (note) onErase(note)
    for (const item of annotations) {
      const hit =
        item.kind === 'ink'
          ? hitsStroke(point, item.geometry as StrokePoint[], 0.012, height / width)
          : item.kind === 'highlight' && Array.isArray(item.geometry)
            ? (item.geometry as [number, number, number, number][]).some((r) => hitsRect(point, r))
            : false
      if (hit) onErase(item)
    }
  }

  const down = (event: PointerEvent<SVGSVGElement>) => {
    if (event.pointerType === 'touch') {
      panning.current = { id: event.pointerId, y: event.clientY }
      return
    }
    event.preventDefault()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    drawing.current = event.pointerId
    const box = event.currentTarget.getBoundingClientRect()
    if (tool === 'note') {
      // 있는 메모를 누르면 그 위에 또 만들지 않고 연다.
      const point = toPagePoint(event.clientX, event.clientY, box)
      const note = noteAt(point)
      if (note) onOpenNote(note)
      else onNote(...point)
      drawing.current = null
    } else if (tool === 'eraser') {
      erase(event)
    } else {
      points.current = [toStrokePoint(event.clientX, event.clientY, event.pressure, box)]
      setDraft(points.current)
    }
  }

  const move = (event: PointerEvent<SVGSVGElement>) => {
    if (panning.current?.id === event.pointerId) {
      window.scrollBy(0, panning.current.y - event.clientY)
      panning.current.y = event.clientY
      return
    }
    if (drawing.current !== event.pointerId) return
    if (tool === 'eraser') {
      erase(event)
    } else if (tool === 'pen') {
      const box = event.currentTarget.getBoundingClientRect()
      points.current = [
        ...points.current,
        toStrokePoint(event.clientX, event.clientY, event.pressure, box),
      ]
      setDraft(points.current)
    }
  }

  const up = (event: PointerEvent<SVGSVGElement>) => {
    if (panning.current?.id === event.pointerId) panning.current = null
    if (drawing.current !== event.pointerId) return
    drawing.current = null
    if (tool === 'pen' && points.current.length > 1) onStroke(points.current)
    points.current = []
    setDraft([])
  }

  return (
    <svg
      className="absolute inset-0 z-10"
      width={width}
      height={height}
      data-testid="ink-layer"
      style={{ pointerEvents: active ? 'auto' : 'none', touchAction: active ? 'none' : 'auto' }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      {annotations
        .filter((a) => a.kind === 'ink')
        .map((a) => (
          <path
            key={a.id}
            data-testid="stroke"
            d={strokePath(a.geometry as StrokePoint[], width, height)}
            fill={COLOR_VALUE[(a.color as HighlightColor) ?? 'blue'] ?? COLOR_VALUE.blue}
          />
        ))}
      {draft.length > 0 && <path d={strokePath(draft, width, height)} fill={COLOR_VALUE[color]} />}
    </svg>
  )
}

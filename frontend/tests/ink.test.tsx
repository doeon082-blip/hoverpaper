import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Annotation } from '@/lib/types'
import { InkLayer } from '@/pdf/InkLayer'
import type { Tool } from '@/pdf/tools'

const stroke: Annotation = {
  id: 'a1',
  updated_at: 'u',
  device_id: 'd',
  deleted_at: null,
  paper_id: 'p1',
  page: 0,
  kind: 'ink',
  color: 'blue',
  quote: null,
  geometry: [
    [0.1, 0.5, 0.5],
    [0.9, 0.5, 0.5],
  ],
  source: 'app',
}

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
    DOMRect.fromRect({ x: 0, y: 0, width: 100, height: 200 }),
  )
})

const note: Annotation = {
  ...stroke,
  id: 'n1',
  kind: 'note',
  geometry: { x: 0.12, y: 0.5, text: '여기' },
}

function draw(tool: Tool, pointerType: string, annotations = [stroke]) {
  const handlers = { onStroke: vi.fn(), onErase: vi.fn(), onNote: vi.fn(), onOpenNote: vi.fn() }
  render(
    <InkLayer width={100} height={200} tool={tool} color="blue" annotations={annotations} {...handlers} />,
  )
  const layer = screen.getByTestId('ink-layer')
  const at = (x: number, y: number) => ({
    pointerId: 1,
    pointerType,
    clientX: x,
    clientY: y,
    pressure: 0.7,
  })
  fireEvent.pointerDown(layer, at(10, 100))
  fireEvent.pointerMove(layer, at(50, 100))
  fireEvent.pointerUp(layer, at(50, 100))
  return { layer, ...handlers }
}

describe('InkLayer', () => {
  it('펜 획은 비율 좌표와 필압으로 저장된다', () => {
    const { onStroke } = draw('pen', 'pen')
    expect(onStroke).toHaveBeenCalledWith([
      [0.1, 0.5, 0.7],
      [0.5, 0.5, 0.7],
    ])
  })

  it('펜 모드에서 손가락은 그리지 않고 화면만 민다(손바닥 무시)', () => {
    const scroll = vi.spyOn(window, 'scrollBy')
    const { onStroke } = draw('pen', 'touch')
    expect(onStroke).not.toHaveBeenCalled()
    expect(scroll).toHaveBeenCalled()
  })

  it('마우스도 그릴 수 있고, 지우개는 닿은 획을 지운다', () => {
    expect(draw('pen', 'mouse').onStroke).toHaveBeenCalled()
  })

  it('지우개', () => {
    expect(draw('eraser', 'pen').onErase).toHaveBeenCalledWith(stroke)
  })

  it('메모 자리', () => {
    expect(draw('note', 'mouse').onNote).toHaveBeenCalledWith(0.1, 0.5)
  })

  it('읽기 모드에서는 입력을 가로채지 않는다', () => {
    expect(draw('read', 'mouse').layer.style.pointerEvents).toBe('none')
  })
})

describe('메모 자리 겹침', () => {
  it('있는 메모를 누르면 새로 만들지 않고 연다', () => {
    const { onNote, onOpenNote } = draw('note', 'mouse', [note])
    expect(onOpenNote).toHaveBeenCalledWith(note)
    expect(onNote).not.toHaveBeenCalled()
  })

  it('지우개로 메모도 지운다', () => {
    expect(draw('eraser', 'pen', [note]).onErase).toHaveBeenCalledWith(note)
  })
})

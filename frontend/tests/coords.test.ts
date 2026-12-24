import { describe, expect, it } from 'vitest'

import { boxesUnderStroke, hitsNote, hitsStroke, mergeRects, toPagePoint, toPageRect, toScreen, toStrokePoint } from '@/pdf/coords'
import type { Rect, StrokePoint } from '@/lib/types'

const page = { left: 100, top: 50, width: 600, height: 800 }

describe('좌표 변환', () => {
  it('화면 → 비율 → 다른 크기의 화면', () => {
    const point = toPagePoint(400, 450, page)
    expect(point).toEqual([0.5, 0.5])
    expect(toScreen(point, 300, 400)).toEqual([150, 200])
    expect(toPagePoint(0, 2000, page)).toEqual([0, 1])
    expect(toPagePoint(10, 10, { ...page, width: 0 })).toEqual([0, 0])
  })

  it('압력과 사각형', () => {
    expect(toStrokePoint(100, 50, 0, page)).toEqual([0, 0, 0.5])
    expect(toStrokePoint(700, 850, 0.8, page)).toEqual([1, 1, 0.8])
    expect(toPageRect({ left: 160, top: 130, width: 300, height: 16 }, page)).toEqual([0.1, 0.1, 0.6, 0.12])
  })

  it('같은 줄 조각은 합친다', () => {
    const rects: Rect[] = [
      [0.1, 0.1, 0.2, 0.12],
      [0.205, 0.1, 0.3, 0.12],
      [0.1, 0.2, 0.2, 0.22],
    ]
    expect(mergeRects(rects)).toEqual([
      [0.1, 0.1, 0.3, 0.12],
      [0.1, 0.2, 0.2, 0.22],
    ])
  })

  it('지우개 판정', () => {
    const stroke: StrokePoint[] = [
      [0.1, 0.5, 0.5],
      [0.9, 0.5, 0.5],
    ]
    expect(hitsStroke([0.5, 0.505], stroke, 0.01)).toBe(true)
    expect(hitsStroke([0.5, 0.6], stroke, 0.01)).toBe(false)
  })

  it('밑줄 아래 낱말만 고른다', () => {
    const words = [
      { text: 'low', rect: [0.1, 0.1, 0.15, 0.12] as Rect },
      { text: 'rank', rect: [0.16, 0.1, 0.22, 0.12] as Rect },
      { text: 'below', rect: [0.1, 0.14, 0.22, 0.16] as Rect },
    ]
    const underline: StrokePoint[] = [
      [0.1, 0.122, 0.5],
      [0.22, 0.123, 0.5],
    ]
    expect(boxesUnderStroke(underline, words).map((w) => w.text)).toEqual(['low', 'rank'])
    expect(boxesUnderStroke([[0.1, 0.5, 0.5]], words)).toEqual([])
  })
})

describe('메모 표시 누르기', () => {
  it('화면에서 22px 안이면 그 메모다(가로세로 비율이 달라도)', () => {
    const note = { x: 0.5, y: 0.5 }
    expect(hitsNote([0.52, 0.5], note, 1000, 2000)).toBe(true) // 20px 옆
    expect(hitsNote([0.5, 0.52], note, 1000, 2000)).toBe(false) // 40px 아래
  })
})

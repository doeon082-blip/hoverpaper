/** 화면 좌표 ↔ 페이지 비율(0~1) 좌표, 그리고 획·사각형의 기하 계산. 전부 순수 함수. */

import type { Rect, StrokePoint } from '@/lib/types'

export interface Box {
  left: number
  top: number
  width: number
  height: number
}

const clamp = (value: number): number => Math.min(1, Math.max(0, value))
const round = (value: number): number => Math.round(value * 100000) / 100000

export function toPagePoint(clientX: number, clientY: number, page: Box): [number, number] {
  if (page.width <= 0 || page.height <= 0) return [0, 0]
  return [round(clamp((clientX - page.left) / page.width)), round(clamp((clientY - page.top) / page.height))]
}

export function toStrokePoint(
  clientX: number,
  clientY: number,
  pressure: number,
  page: Box,
): StrokePoint {
  const [x, y] = toPagePoint(clientX, clientY, page)
  // 마우스는 압력이 0 또는 0.5라서 가운데 값으로 둔다.
  return [x, y, pressure > 0 ? round(clamp(pressure)) : 0.5]
}

export function toScreen(point: readonly number[], width: number, height: number): [number, number] {
  return [point[0] * width, point[1] * height]
}

export function toPageRect(rect: Box, page: Box): Rect {
  const [x0, y0] = toPagePoint(rect.left, rect.top, page)
  const [x1, y1] = toPagePoint(rect.left + rect.width, rect.top + rect.height, page)
  return [x0, y0, x1, y1]
}

/** 같은 줄의 조각난 선택 사각형을 하나로 합친다. */
export function mergeRects(rects: Rect[]): Rect[] {
  const sorted = [...rects]
    .filter(([x0, y0, x1, y1]) => x1 - x0 > 0.001 && y1 - y0 > 0.001)
    .sort((a, b) => a[1] - b[1] || a[0] - b[0])
  const merged: Rect[] = []
  for (const rect of sorted) {
    const last = merged[merged.length - 1]
    const sameLine = last && Math.abs(last[1] - rect[1]) < (rect[3] - rect[1]) / 2
    if (sameLine && rect[0] <= last[2] + 0.02) {
      last[0] = Math.min(last[0], rect[0])
      last[1] = Math.min(last[1], rect[1])
      last[2] = Math.max(last[2], rect[2])
      last[3] = Math.max(last[3], rect[3])
    } else {
      merged.push([...rect])
    }
  }
  return merged
}

function segmentDistance(px: number, py: number, a: readonly number[], b: readonly number[]): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const length = dx * dx + dy * dy
  const t = length === 0 ? 0 : clamp(((px - a[0]) * dx + (py - a[1]) * dy) / length)
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy))
}

/** 메모 표시(지름 44px)를 눌렀는가. 좌표는 페이지 비율, 거리는 화면 픽셀. */
export function hitsNote(
  point: readonly [number, number],
  note: { x: number; y: number },
  width: number,
  height: number,
): boolean {
  return Math.hypot((point[0] - note.x) * width, (point[1] - note.y) * height) <= 22
}

/** 지우개: 점이 획에서 radius 안에 있는가. aspect = 페이지 높이/너비(가로세로 거리를 같게). */
export function hitsStroke(
  point: readonly [number, number],
  stroke: StrokePoint[],
  radius: number,
  aspect = 1,
): boolean {
  const px = point[0]
  const py = point[1] * aspect
  const scaled = stroke.map((p) => [p[0], p[1] * aspect])
  if (scaled.length === 1) return Math.hypot(px - scaled[0][0], py - scaled[0][1]) <= radius
  return scaled.some((a, i) => i > 0 && segmentDistance(px, py, scaled[i - 1], a) <= radius)
}

export function hitsRect(point: readonly [number, number], rect: Rect): boolean {
  return point[0] >= rect[0] && point[0] <= rect[2] && point[1] >= rect[1] && point[1] <= rect[3]
}

/**
 * 펜 밑줄 아래 낱말 찾기. 획의 점이 낱말 상자의 아래쪽 절반~바로 밑에 있고
 * 낱말 너비의 절반 이상을 지나면 '밑줄 친' 것으로 본다.
 */
export function boxesUnderStroke<T extends { rect: Rect }>(stroke: StrokePoint[], words: T[]): T[] {
  return words.filter(({ rect: [x0, y0, x1, y1] }) => {
    const height = y1 - y0
    let min = Infinity
    let max = -Infinity
    for (let i = 0; i < stroke.length; i++) {
      // 점 사이를 촘촘히 채워 빠르게 그은 획도 잡는다.
      const [ax, ay] = stroke[i]
      const [bx, by] = stroke[Math.min(i + 1, stroke.length - 1)]
      for (let step = 0; step <= 10; step++) {
        const x = ax + ((bx - ax) * step) / 10
        const y = ay + ((by - ay) * step) / 10
        if (y >= y0 + height * 0.5 && y <= y1 + height * 0.6 && x >= x0 && x <= x1) {
          min = Math.min(min, x)
          max = Math.max(max, x)
        }
      }
    }
    return max - min >= (x1 - x0) * 0.5
  })
}

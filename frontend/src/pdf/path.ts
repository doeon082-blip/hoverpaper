/** 펜 획(비율 좌표) → SVG 경로. */

import getStroke from 'perfect-freehand'

import type { StrokePoint } from '@/lib/types'

export function strokePath(points: StrokePoint[], width: number, height: number): string {
  if (points.length === 0) return ''
  const hasPressure = points.some((p) => p[2] !== 0.5)
  const outline = getStroke(
    points.map(([x, y, pressure]) => [x * width, y * height, pressure]),
    { size: Math.max(2, width / 300), thinning: 0.6, simulatePressure: !hasPressure },
  )
  if (outline.length === 0) return ''
  const [first, ...rest] = outline
  return `M ${first[0]} ${first[1]} ${rest.map(([x, y]) => `L ${x} ${y}`).join(' ')} Z`
}

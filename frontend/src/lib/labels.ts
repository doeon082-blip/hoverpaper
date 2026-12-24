import type { KnowState, Level } from './types'

export const STATE_LABEL: Record<KnowState, string> = {
  known: '알아',
  fuzzy: '헷갈려',
  unknown: '몰라',
}

export const LEVEL_LABEL: Record<Level, string> = {
  easy: '쉽게',
  normal: '보통',
  deep: '깊게',
}

export const HIGHLIGHT_COLORS = [
  'yellow',
  'orange',
  'red',
  'pink',
  'purple',
  'blue',
  'green',
  'gray',
] as const
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number]

export const COLOR_LABEL: Record<HighlightColor, string> = {
  yellow: '노랑',
  orange: '주황',
  red: '빨강',
  pink: '분홍',
  purple: '보라',
  blue: '파랑',
  green: '초록',
  gray: '회색',
}

export const COLOR_VALUE: Record<HighlightColor, string> = {
  yellow: '#facc15',
  orange: '#fb923c',
  red: '#f87171',
  pink: '#f472b6',
  purple: '#c084fc',
  blue: '#60a5fa',
  green: '#4ade80',
  gray: '#9ca3af',
}

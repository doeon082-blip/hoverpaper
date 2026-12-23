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

export const HIGHLIGHT_COLORS = ['yellow', 'green', 'pink', 'blue'] as const
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number]

export const COLOR_LABEL: Record<HighlightColor, string> = {
  yellow: '노랑',
  green: '초록',
  pink: '분홍',
  blue: '파랑',
}

export const COLOR_VALUE: Record<HighlightColor, string> = {
  yellow: '#facc15',
  green: '#4ade80',
  pink: '#f472b6',
  blue: '#60a5fa',
}

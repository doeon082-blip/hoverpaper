/** 화면 테마 목록. classes는 <html>에 붙는 이름이고, 색은 index.css에 있다. */

export const THEMES = {
  light: { label: '형광펜', classes: [] },
  cream: { label: '종이', classes: ['cream'] },
  sepia: { label: '세피아', classes: ['theme-sepia'] },
  dark: { label: '어둡게', classes: ['dark'] },
  mono: { label: '흑백', classes: ['mono'] },
  'mono-dark': { label: '흑백 반전', classes: ['dark', 'mono'] },
  sea: { label: '바다', classes: ['sea'] },
  blossom: { label: '벚꽃', classes: ['blossom'] },
  contrast: { label: '고대비', classes: ['contrast'] },
} as const

export type Theme = keyof typeof THEMES
export type ReadingMode = Theme | 'system'

export const THEME_CLASSES = [...new Set(Object.values(THEMES).flatMap((t) => t.classes))]

export const MODE_OPTIONS: [ReadingMode, string][] = [
  ['system', '시스템'],
  ...(Object.keys(THEMES) as Theme[]).map((id): [ReadingMode, string] => [id, THEMES[id].label]),
]

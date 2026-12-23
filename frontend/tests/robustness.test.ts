/** 저장된 값이 깨지거나 손댄 상태를 흉내 낸다. */

import { afterEach, describe, expect, it } from 'vitest'

import { getSettings, resetSettingsCache } from '@/lib/settings'

const load = (raw: string) => {
  localStorage.setItem('hp.settings', raw)
  resetSettingsCache()
  return getSettings()
}

describe('이상한 저장값', () => {
  afterEach(() => {
    localStorage.clear()
    resetSettingsCache()
  })

  it.each(['', 'null', '[]', '"x"', '{', '123', '{"__proto__":{"a":1}}'])('%s 여도 기본값으로 켜진다', (raw) => {
    expect(load(raw)).toMatchObject({ fontScale: 1, pairs: 5, speechRate: 1, readingMode: 'system' })
  })

  it.each(['toString', 'neon', 'constructor'])('없는 테마 %s는 시스템 테마로', async (mode) => {
    expect(load(`{"readingMode":"${mode}"}`).readingMode).toBe('system')
    const { applyTheme } = await import('@/lib/theme')
    applyTheme(mode as never) // 저장값을 거치지 않아도 켜져야 한다.
  })

  it('종류나 범위가 틀린 값은 버린다', () => {
    const s = load('{"fontScale":99,"pairs":"7","speechRate":50,"lineGap":"huge","level":null,"bodyFont":"sans"}')
    expect(s).toMatchObject({ fontScale: 1.5, pairs: 5, speechRate: 1, lineGap: 'normal', level: 'normal', bodyFont: 'sans' })
  })
})

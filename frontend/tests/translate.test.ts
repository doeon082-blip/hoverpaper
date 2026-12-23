import { describe, expect, it } from 'vitest'

import { head } from '@/lib/text'
import { pieces, strangeNumbers, targetFor } from '@/lib/translate'

describe('번역 준비', () => {
  it('글의 언어를 보고 반대쪽으로 옮긴다', () => {
    expect(targetFor('The study shows 3 results.')).toBe('ko')
    expect(targetFor('장학금은 2027년에 지급합니다.')).toBe('en')
    expect(targetFor('')).toBe('ko')
  })

  it('원문에 없는 숫자를 찾는다', () => {
    expect(strangeNumbers('1,500,000원, 2월 26일', '150만 원, 2월 26일')).toEqual(['150'])
    expect(strangeNumbers('1,500,000원', '1500000원')).toEqual([])
  })

  it('글자를 잃지 않고 크기 안에서 나눈다', () => {
    const long = `${'One sentence here. '.repeat(300)}\n둘째 문단.\n${'x'.repeat(4000)}`
    const parts = pieces(long)
    expect(parts.every((p) => p.length <= 1500)).toBe(true)
    expect(parts.join('').replace(/\s/g, '')).toBe(long.replace(/\s/g, ''))
  })

  it('이모지를 반 토막 내지 않는다(서버는 반 토막 글자를 거절한다)', () => {
    const half = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/
    expect(pieces(`a${'😀'.repeat(2000)}`).filter((p) => half.test(p))).toEqual([])
    expect(head('ab😀', 3)).toBe('ab😀')
    expect(head('ab😀c', 3)).toBe('ab😀')
    expect(head('abc', 5)).toBe('abc')
  })
})

describe('서류 훑기 엔진(wasm)', () => {
  it('저장소에 든 wasm이 접힌 줄을 이어서 읽는다', async () => {
    const { readFileSync } = await import('node:fs')
    const { instance } = await WebAssembly.instantiate(readFileSync('src/lib/scan/scan.wasm'))
    const { runScan } = await import('@/lib/scan')
    const folded =
      'The committee will review every application that arrives before the\nannounced deadline and must reply in writing.'
    expect(runScan(instance.exports as never, folded).sentences).toBe(1)
  })
})

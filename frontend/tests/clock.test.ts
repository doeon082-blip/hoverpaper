import { describe, expect, it } from 'vitest'

import { uuidv7 } from '@/lib/id'
import { Clock } from '@/sync/clock'

describe('Clock', () => {
  it('부를 때마다 커지고, 글자 순서가 시간 순서', () => {
    let now = 1_800_000_000_000
    const clock = new Clock('a', () => now)
    const first = clock.now()
    const second = clock.now()
    now += 1
    const third = clock.now()
    expect([third, first, second].sort()).toEqual([first, second, third])
    expect(first).toBe('1800000000000-0000-a')
  })

  it('빠른 시계의 변경을 받은 뒤의 수정은 항상 더 뒤', () => {
    const fast = new Clock('fast', () => 1_800_000_600_000)
    const slow = new Clock('slow', () => 1_800_000_000_000)
    const theirs = fast.now()
    slow.receive(theirs)
    slow.receive('garbage')
    expect(slow.now() > theirs).toBe(true)
  })

  it('기기 id의 이상한 글자는 바꾸고, UUIDv7은 시간 순', () => {
    expect(new Clock('내 폰', () => 1).now().endsWith('-___')).toBe(true)
    const [a, b] = [uuidv7(1000), uuidv7(2000)]
    expect(a < b).toBe(true)
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })
})

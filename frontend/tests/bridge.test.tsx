import { act, render } from '@testing-library/react'
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import { NativeBridge } from '@/components/NativeBridge'

const connectNative = vi.hoisted(() => vi.fn(async () => () => {}))
vi.mock('@/lib/platform', () => ({ connectNative }))

describe('앱 밖에서 들어온 것 받기', () => {
  it('화면을 옮겨 다녀도 다시 연결하지 않는다(처음 연 파일을 또 열지 않게)', async () => {
    let navigate: NavigateFunction = () => {}
    function Grab() {
      navigate = useNavigate()
      return null
    }
    render(
      <MemoryRouter>
        <NativeBridge />
        <Grab />
      </MemoryRouter>,
    )
    await act(async () => void navigate('/papers/p1'))
    await act(async () => void navigate('/'))
    expect(connectNative).toHaveBeenCalledTimes(1)
  })
})

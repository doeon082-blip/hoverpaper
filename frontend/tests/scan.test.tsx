import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import { readDocument } from '@/lib/documents'
import ScanPage from '@/pages/ScanPage'

vi.mock('@/lib/documents', async (load) => ({
  ...(await load<typeof import('@/lib/documents')>()),
  readDocument: vi.fn(),
}))
vi.mock('@/lib/scan', async (load) => ({
  ...(await load<typeof import('@/lib/scan')>()),
  scanText: vi.fn(async (text: string) => ({
    words: 1,
    sentences: 1,
    minutes: 1,
    level: '',
    outline: [],
    summary: [text],
    todos: [],
    dates: [],
    money: [],
    keywords: [],
  })),
}))

describe('서류 훑기', () => {
  it('큰 파일이 늦게 읽혀도 나중에 고른 파일의 내용이 남는다', async () => {
    let finishBig: (text: string) => void = () => {}
    vi.mocked(readDocument).mockImplementation((file) =>
      file.name === 'big.pdf'
        ? new Promise((resolve) => (finishBig = resolve))
        : Promise.resolve('작은 파일의 글'),
    )
    render(
      <MemoryRouter>
        <ScanPage />
      </MemoryRouter>,
    )
    const input = screen.getByLabelText(/파일 열기/)
    const pick = (name: string) => fireEvent.change(input, { target: { files: [new File(['x'], name)] } })
    pick('big.pdf')
    pick('small.txt')
    const box = screen.getByLabelText('훑어볼 글')
    await waitFor(() => expect(box).toHaveValue('작은 파일의 글'))
    await act(async () => finishBig('큰 파일의 글'))
    expect(box).toHaveValue('작은 파일의 글')
    expect(screen.getByRole('region', { name: '핵심으로 보이는 문장' })).toHaveTextContent('작은 파일의 글')
  })
})

import { fireEvent, render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import App from '@/App'

test('앱 이름이 제목으로 보인다', () => {
  render(<App />)
  expect(screen.getByRole('heading', { name: 'HoverPaper' })).toBeInTheDocument()
})

test('설정을 처음 열 때 보던 화면이 "불러오는 중"으로 바뀌지 않는다', async () => {
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: '설정' }))
  expect(screen.queryByText('불러오는 중…')).not.toBeInTheDocument()
  expect(await screen.findByRole('dialog')).toBeInTheDocument()
})

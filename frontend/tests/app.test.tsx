import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import App from '@/App'

test('앱 이름이 제목으로 보인다', () => {
  render(<App />)
  expect(screen.getByRole('heading', { name: 'HoverPaper' })).toBeInTheDocument()
})

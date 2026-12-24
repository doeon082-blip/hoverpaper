/** 클라우드 모드 로그인. Supabase 라이브러리는 가짜로 바꿔 네트워크를 쓰지 않는다. */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, test, vi } from 'vitest'

import App from '@/App'
import { getSettings, updateSettings } from '@/lib/settings'

import { fakeServer, resetLocal } from './fakeServer'

type Listener = (event: string, session: { access_token: string } | null) => void

const supabase = vi.hoisted(() => {
  const state = {
    listener: null as Listener | null,
    session: null as { access_token: string } | null,
  }
  const emit = (event: string, token: string | null) => {
    state.session = token ? { access_token: token } : null
    state.listener?.(event, state.session)
  }
  const auth = {
    onAuthStateChange: vi.fn((listener: Listener) => {
      state.listener = listener
      queueMicrotask(() => listener('INITIAL_SESSION', state.session))
      return { data: { subscription: { unsubscribe: () => (state.listener = null) } } }
    }),
    signInWithPassword: vi.fn(async ({ password }: { email: string; password: string }) => {
      if (password !== 'right') return { error: { code: 'invalid_credentials', status: 400 } }
      emit('SIGNED_IN', 'token-1')
      return { error: null }
    }),
    signOut: vi.fn(async (_options: { scope: string }) => {
      emit('SIGNED_OUT', null)
      return { error: null }
    }),
    refreshSession: vi.fn(async () => ({ error: null })),
  }
  return { state, emit, auth, createClient: vi.fn(() => ({ auth })) }
})

vi.mock('@supabase/supabase-js', () => ({ createClient: supabase.createClient }))

const health = (mode: 'local' | 'supabase') => () => ({
  status: 'ok',
  mode,
  llm_provider: 'fake',
  model: 'fake-1',
  llm_ready: true,
})

beforeEach(async () => {
  vi.clearAllMocks()
  supabase.state.session = null
  vi.stubEnv('VITE_SUPABASE_URL', 'https://project.invalid')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'test-publishable-key')
  window.history.replaceState(null, '', '/')
  await resetLocal()
})

const headers = () => {
  const calls = vi.mocked(fetch).mock.calls
  return calls
    .filter(([url]) => String(url).endsWith('/papers'))
    .map(([, init]) => (init?.headers as Record<string, string> | undefined)?.Authorization)
}

test('로그인하기 전에는 화면 대신 로그인, 로그인하면 토큰을 붙여 요청한다', async () => {
  fakeServer({ 'GET /health': health('supabase'), 'GET /papers': () => [] })
  render(<App />)

  const email = await screen.findByLabelText('이메일')
  expect(screen.queryByRole('navigation', { name: '메뉴' })).not.toBeInTheDocument()

  fireEvent.change(email, { target: { value: ' me@example.com ' } })
  fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'wrong' } })
  fireEvent.click(screen.getByRole('button', { name: '로그인' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('이메일이나 비밀번호가 맞지 않아요.')

  fireEvent.change(screen.getByLabelText('비밀번호'), { target: { value: 'right' } })
  fireEvent.click(screen.getByRole('button', { name: '로그인' }))
  expect(await screen.findByRole('navigation', { name: '메뉴' })).toBeInTheDocument()
  expect(supabase.auth.signInWithPassword).toHaveBeenLastCalledWith({
    email: 'me@example.com',
    password: 'right',
  })
  expect(getSettings().token).toBe('token-1')
  await waitFor(() => expect(headers()).toContain('Bearer token-1'))
})

test('설정에서 로그아웃하면 토큰을 지우고 로그인 화면으로', async () => {
  supabase.state.session = { access_token: 'token-2' }
  fakeServer({ 'GET /health': health('supabase'), 'GET /papers': () => [] })
  render(<App />)
  await waitFor(() => expect(getSettings().token).toBe('token-2'))

  fireEvent.click(screen.getByRole('button', { name: '설정' }))
  fireEvent.click(await screen.findByRole('button', { name: '로그아웃' }))

  expect(await screen.findByLabelText('이메일')).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  expect(getSettings().token).toBe('')
})

test('서버가 토큰을 거절하면 새로 받아 본다', async () => {
  supabase.state.session = { access_token: 'old' }
  const refused = () =>
    new Response(JSON.stringify({ detail: { code: 'UNAUTHORIZED', message: '다시' } }), {
      status: 401,
    })
  fakeServer({ 'GET /health': health('supabase'), 'GET /papers': refused })
  render(<App />)
  await waitFor(() => expect(supabase.auth.refreshSession).toHaveBeenCalled())
  act(() => supabase.emit('SIGNED_OUT', null)) // 새로 받지 못하면 라이브러리가 알려 준다.
  expect(await screen.findByLabelText('이메일')).toBeInTheDocument()
})

test('로컬 모드 서버에서는 Supabase를 부르지 않고 저장된 토큰을 건드리지 않는다', async () => {
  updateSettings({ token: 'device-token' })
  const server = fakeServer({ 'GET /health': health('local'), 'GET /papers': () => [] })
  render(<App />)
  await waitFor(() => expect(server.calls.map((c) => c.path)).toContain('/health'))
  expect(await screen.findByRole('navigation', { name: '메뉴' })).toBeInTheDocument()
  expect(supabase.createClient).not.toHaveBeenCalled()
  expect(supabase.auth.onAuthStateChange).not.toHaveBeenCalled()
  expect(getSettings().token).toBe('device-token')
})

test('로그인 설정이 없는 앱은 이유를 알려 준다', async () => {
  vi.stubEnv('VITE_SUPABASE_URL', '')
  updateSettings({ token: 'kept' })
  fakeServer({ 'GET /health': health('supabase'), 'GET /papers': () => [] })
  render(<App />)
  expect(await screen.findByRole('alert')).toHaveTextContent('로그인 설정이 없어요')
  expect(supabase.createClient).not.toHaveBeenCalled()
})

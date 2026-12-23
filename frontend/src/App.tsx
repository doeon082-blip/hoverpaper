/** 앱의 뿌리: 라우터, 위쪽 막대, 동기화 시작, 알림. 무거운 화면은 필요할 때 불러온다. */

import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, HashRouter, Link, NavLink, Route, Routes } from 'react-router-dom'

import { NativeBridge } from '@/components/NativeBridge'
import { SpeakSelection } from '@/components/SpeakSelection'
import { SyncBadge } from '@/components/SyncBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { usePairing } from '@/hooks/usePairing'
import { api } from '@/lib/api'
import { takeCodeFromLink } from '@/lib/pairing'
import { DEMO } from '@/lib/platform'
import { useTheme } from '@/lib/theme'
import LibraryPage from '@/pages/LibraryPage'

const ReaderPage = lazy(() => import('@/pages/ReaderPage'))
const VocabPage = lazy(() => import('@/pages/VocabPage'))
const ReviewPage = lazy(() => import('@/pages/ReviewPage'))
const SettingsSheet = lazy(() => import('@/components/SettingsSheet'))
const Toaster = lazy(() => import('sonner').then((m) => ({ default: m.Toaster })))

/** 다른 기기에 열려 있는 동안 위에 표시(맥에서만 답이 온다). */
function RemoteBadge() {
  const remote = useQuery({ queryKey: ['remote'], queryFn: api.remoteAccess, retry: false })
  return remote.data?.enabled ? <Badge variant="outline">다른 기기 연결 켜짐</Badge> : null
}

// 체험판은 어느 정적 호스팅의 어느 경로에서도 새로고침이 되게 주소의 # 뒤를 쓴다.
const Router = DEMO ? HashRouter : BrowserRouter

function Shell() {
  const theme = useTheme()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const pair = usePairing()

  useEffect(() => {
    const code = takeCodeFromLink()
    if (code) void pair(code)
  }, [pair])

  useEffect(() => {
    let stop: (() => void) | undefined
    let cancelled = false
    // 동기화(Dexie)는 첫 화면을 그린 뒤에 불러온다.
    void import('@/sync/engine').then((engine) => {
      if (!cancelled) stop = engine.startSync()
    })
    return () => {
      cancelled = true
      stop?.()
    }
  }, [])

  return (
    <Router>
      <NativeBridge />
      <SpeakSelection />
      <header className="flex flex-wrap items-center gap-2 border-b px-4 py-2">
        <h1 className="mr-auto text-lg font-semibold">
          <Link to="/">HoverPaper</Link>
        </h1>
        <RemoteBadge />
        <SyncBadge />
        {(
          [
            ['/review', '복습'],
            ['/vocab', '단어장'],
          ] as const
        ).map(([to, label]) => (
          <Button
            key={to}
            asChild
            variant="ghost"
            size="sm"
            className="aria-[current=page]:bg-muted aria-[current=page]:font-bold"
          >
            <NavLink to={to}>{label}</NavLink>
          </Button>
        ))}
        <Button variant="ghost" size="sm" onClick={() => setSettingsOpen(true)}>
          설정
        </Button>
      </header>
      {DEMO && (
        <p role="note" className="border-b bg-muted px-4 py-2 text-sm">
          체험판이에요. 예시 글 2편과 미리 만든 설명으로 써 보세요. 내 기록은 이 브라우저에만
          저장되고, 창을 닫아도 남아요.
        </p>
      )}
      <Suspense
        fallback={
          <p role="status" className="p-4">
            불러오는 중…
          </p>
        }
      >
        <Routes>
          <Route path="/" element={<LibraryPage />} />
          <Route path="/papers/:id" element={<ReaderPage />} />
          <Route path="/vocab" element={<VocabPage />} />
          <Route path="/review" element={<ReviewPage />} />
          <Route path="*" element={<LibraryPage />} />
        </Routes>
        {settingsOpen && <SettingsSheet open onOpenChange={setSettingsOpen} />}
      </Suspense>
      <Suspense fallback={null}>
        <Toaster theme={theme} position="top-center" />
      </Suspense>
    </Router>
  )
}

export default function App() {
  const [client] = useState(() => new QueryClient())
  return (
    <QueryClientProvider client={client}>
      <Shell />
    </QueryClientProvider>
  )
}

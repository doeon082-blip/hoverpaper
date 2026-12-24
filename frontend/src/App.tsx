/** 앱의 뿌리: 라우터, 위쪽 막대, 동기화 시작, 알림. 무거운 화면은 필요할 때 불러온다. */

import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { BookA, FileSearch, Gamepad2, RotateCcw, Settings } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, HashRouter, Link, Navigate, NavLink, Route, Routes } from 'react-router-dom'

import { NativeBridge } from '@/components/NativeBridge'
import { SpeakSelection } from '@/components/SpeakSelection'
import { SyncBadge } from '@/components/SyncBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useCloudAuth } from '@/hooks/useCloudAuth'
import { usePairing } from '@/hooks/usePairing'
import { api } from '@/lib/api'
import { takeCodeFromLink } from '@/lib/pairing'
import { DEMO } from '@/lib/platform'
import { useTheme } from '@/lib/theme'
import LibraryPage from '@/pages/LibraryPage'

const ReaderPage = lazy(() => import('@/pages/ReaderPage'))
const VocabPage = lazy(() => import('@/pages/VocabPage'))
const ReviewPage = lazy(() => import('@/pages/ReviewPage'))
const ReportPage = lazy(() => import('@/pages/ReportPage'))
const PlayPage = lazy(() => import('@/pages/PlayPage'))
const ScanPage = lazy(() => import('@/pages/ScanPage'))
const LoginPage = lazy(() => import('@/pages/LoginPage'))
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
  // 서버가 클라우드 모드라고 하면 로그인을 지켜본다. 서버에 닿지 않으면 막지 않는다.
  const health = useQuery({ queryKey: ['health'], queryFn: api.health, retry: false, staleTime: 60_000 })
  const cloud = health.data?.mode === 'supabase'
  const auth = useCloudAuth(cloud)
  const locked = auth === 'signed-out' || auth === 'unconfigured'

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
      <header className="flex flex-wrap items-center gap-2 border-b-[1.5px] border-sheet-line bg-card px-4 py-2">
        <h1 className="mr-auto text-xl font-extrabold tracking-tight">
          <Link to="/" className="flex items-center gap-1.5">
            <Logo />
            <span className="lowercase">HoverPaper</span>
          </Link>
        </h1>
        {!cloud && <RemoteBadge />}
        {!DEMO && !locked && <SyncBadge cloud={cloud} />}
        {/* 좁은 화면에서는 메뉴를 아래 줄에 고르게 편다. */}
        {!locked && (
          <nav aria-label="메뉴" className="order-last flex w-full justify-around sm:order-none sm:w-auto">
            {(
              [
                ['/scan', '서류', FileSearch],
                ['/play', '놀이', Gamepad2],
                ['/review', '복습', RotateCcw],
                ['/vocab', '단어장', BookA],
              ] as const
            ).map(([to, label, Icon]) => (
              <Button
                key={to}
                asChild
                variant="ghost"
                size="sm"
                className="aria-[current=page]:bg-brand aria-[current=page]:font-bold aria-[current=page]:text-brand-foreground aria-[current=page]:hover:bg-brand aria-[current=page]:hover:text-brand-foreground"
              >
                <NavLink to={to}>
                  <Icon aria-hidden />
                  {label}
                </NavLink>
              </Button>
            ))}
          </nav>
        )}
        <Button variant="ghost" size="sm" aria-label="설정" onClick={() => setSettingsOpen(true)}>
          <Settings aria-hidden />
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
        {locked ? (
          // 주소는 그대로 둔다: 로그인하면 보던 화면이 나온다.
          <LoginPage configured={auth !== 'unconfigured'} />
        ) : (
          <Routes>
            <Route path="/" element={<LibraryPage />} />
            <Route path="/papers/:id" element={<ReaderPage />} />
            <Route path="/vocab" element={<VocabPage />} />
            <Route path="/report" element={<ReportPage />} />
            <Route path="/review" element={<ReviewPage />} />
            <Route path="/play" element={<PlayPage />} />
            <Route path="/scan" element={<ScanPage />} />
            <Route path="/login" element={<Navigate to="/" replace />} />
            <Route path="*" element={<LibraryPage />} />
          </Routes>
        )}
      </Suspense>
      {/* 설정 창은 따로 감싼다: 화면과 같이 감싸면 처음 열 때 뒤 화면이 "불러오는 중"으로
          바뀌고, 문서 높이가 줄어 읽던 위치를 잃는다. */}
      <Suspense fallback={null}>
        {settingsOpen && <SettingsSheet open onOpenChange={setSettingsOpen} />}
      </Suspense>
      <Suspense fallback={null}>
        <Toaster theme={theme} position="top-center" />
      </Suspense>
    </Router>
  )
}

/** 잉크색 책에 형광 견출지. 파비콘과 같은 모양. */
function Logo() {
  return (
    <svg aria-hidden viewBox="0 0 28 32" className="h-7 w-6">
      <rect x="1" y="1" width="21" height="30" rx="4" className="fill-foreground" />
      <rect x="19" y="7" width="8" height="6" rx="1" fill="var(--brand)" />
      <rect x="5" y="15" width="13" height="5" fill="var(--brand)" />
      <rect x="5" y="23" width="9" height="2.5" rx="1" className="fill-card" />
    </svg>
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

/** 클라우드 모드의 로그인 화면(S1). 계정은 서버 주인이 만들어 주므로 가입 화면은 없다. */

import { useState, type FormEvent } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { signIn } from '@/lib/cloudAuth'

export default function LoginPage({ configured }: { configured: boolean }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    setError((await signIn(email.trim(), password)) ?? '')
    setBusy(false)
  }

  if (!configured) {
    return (
      <main className="mx-auto max-w-sm space-y-2 p-6">
        <h2 className="text-lg font-bold">로그인</h2>
        <p role="alert">
          이 서버는 로그인이 필요한데, 이 앱에는 로그인 설정이 없어요. 서버가 보여 주는 웹 주소로
          열어 주세요.
        </p>
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-sm space-y-3 p-6">
      <h2 className="text-lg font-bold">로그인</h2>
      <p className="text-sm text-muted-foreground">서버 주인이 만들어 준 계정으로 들어와요.</p>
      <form className="space-y-2" onSubmit={(event) => void submit(event)}>
        <Input
          type="email"
          aria-label="이메일"
          placeholder="이메일"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <Input
          type="password"
          aria-label="비밀번호"
          placeholder="비밀번호"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? '로그인 중…' : '로그인'}
        </Button>
      </form>
    </main>
  )
}

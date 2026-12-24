/** 설정: 읽기 모드, 난이도, 서버 주소와 기기 연결, 아는 용어, 백업. */

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { lazy, Suspense, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Toggle } from '@/components/ui/toggle'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { usePairing } from '@/hooks/usePairing'
import { useTermStates } from '@/hooks/useTermStates'
import { api, serverUrl } from '@/lib/api'
import { isLoopbackUrl, isPlainRemote, withScheme } from '@/lib/network'
import { LEVEL_LABEL } from '@/lib/labels'
import { errorMessage } from '@/lib/messages'
import {
  canChangeServer,
  canHostDevices,
  canUpdate,
  canUsePhoneModel,
  checkForUpdate,
  DEMO,
  saveFile,
  type AppUpdate,
} from '@/lib/platform'
import { resetLookSettings, updateSettings, useSettings } from '@/lib/settings'
import { MODE_OPTIONS } from '@/lib/themes'
import type { Level } from '@/lib/types'

// 폰 모델 화면과 플러그인은 안드로이드에서만 불러온다.
const PhoneModelSettings = lazy(() => import('./PhoneModelSettings'))

function UpdateCheck() {
  const [found, setFound] = useState<AppUpdate | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const attempt = async (work: () => Promise<void>) => {
    setBusy(true)
    try {
      await work()
    } catch {
      setMessage('업데이트를 확인하지 못했어요. 맥 서버를 켜고 다시 눌러 주세요.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-1">
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={() =>
          void attempt(async () => {
            const update = await checkForUpdate()
            setFound(update)
            setMessage(update ? `새 버전 ${update.version}이 있어요.` : '최신 버전이에요.')
          })
        }
      >
        앱 새 버전 확인
      </Button>
      {message && <p role="status">{message}</p>}
      {found && (
        <Button size="sm" disabled={busy} onClick={() => void attempt(found.install)}>
          설치하기
        </Button>
      )}
    </div>
  )
}

function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: [T, string][]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div className="space-y-1">
      <h3 className="font-medium">{label}</h3>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
        {options.map(([option, text]) => (
          <Button
            key={option}
            size="sm"
            variant={value === option ? 'default' : 'outline'}
            aria-pressed={value === option}
            onClick={() => onChange(option)}
          >
            {text}
          </Button>
        ))}
      </div>
    </div>
  )
}

/** 다른 기기(폰·아이패드)를 이 맥에 연결한다. 맥에서 열었을 때만 보인다. */
function HostDevices() {
  const client = useQueryClient()
  const remote = useQuery({ queryKey: ['remote'], queryFn: api.remoteAccess, retry: false })
  const devices = useQuery({ queryKey: ['devices'], queryFn: api.devices, retry: false })
  const [pairing, setPairing] = useState<{ code: string; urls: string[]; qr: string } | null>(null)

  const attempt = async (task: () => Promise<unknown>) => {
    try {
      await task()
      await client.invalidateQueries()
    } catch (error) {
      toast(errorMessage(error))
    }
  }

  return (
    <div className="space-y-2">
      <h3 className="font-medium">다른 기기 연결</h3>
      <Button
        size="sm"
        variant={remote.data?.enabled ? 'default' : 'outline'}
        aria-pressed={remote.data?.enabled ?? false}
        onClick={() => void attempt(() => api.setRemoteAccess(!remote.data?.enabled))}
      >
        {remote.data?.enabled ? '켜짐 (누르면 끔)' : '꺼짐 (누르면 켬)'}
      </Button>
      {remote.data?.enabled && (
        <p className="text-muted-foreground">
          같은 네트워크에서 평문 http로 연결돼요. 공용 와이파이에서는 끄고, 가능하면 Tailscale을
          쓰세요.
        </p>
      )}
      <Button size="sm" onClick={() => void attempt(async () => setPairing(await api.pairingCode()))}>
        6자리 코드 만들기
      </Button>
      {pairing && (
        <div role="status" className="rounded-lg border p-3">
          <p className="font-mono text-2xl tracking-widest">{pairing.code}</p>
          <p className="text-muted-foreground">5분 안에 한 번만 쓸 수 있어요.</p>
          {pairing.qr && (
            <>
              <img src={pairing.qr} alt="연결 QR 코드" className="my-2 size-44" />
              <p>새 기기의 카메라로 찍으면 바로 연결돼요.</p>
            </>
          )}
          {pairing.urls.length === 0 && (
            <p>
              이 네트워크에서는 직접 연결할 주소가 없어요. 맥과 기기에 Tailscale을 켜고 다시
              만들어 주세요.
            </p>
          )}
          {pairing.urls.map((url) => (
            <p key={url} className="font-mono break-all">
              {url}
            </p>
          ))}
        </div>
      )}
      <ul className="space-y-1">
        {devices.data
          ?.filter((d) => !d.revoked_at)
          .map((device) => (
            <li key={device.id} className="flex items-center justify-between gap-2">
              <span>{device.name}</span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void attempt(() => api.revokeDevice(device.id))}
              >
                연결 끊기
              </Button>
            </li>
          ))}
      </ul>
    </div>
  )
}

/** 클라우드 모드: 기기 코드 대신 계정으로 연결한다. */
function CloudAccount({ onDone }: { onDone: () => void }) {
  const logout = async () => {
    const { signOut } = await import('@/lib/cloudAuth')
    await signOut()
    onDone()
  }
  return (
    <div className="space-y-2">
      <h3 className="font-medium">계정</h3>
      <p className="text-muted-foreground">
        로그아웃은 이 기기의 로그인만 풀어요. 저장한 자료는 서버에 남아요.
      </p>
      <Button size="sm" variant="outline" onClick={() => void logout()}>
        로그아웃
      </Button>
    </div>
  )
}

/** 이 기기를 맥에 연결한다(폰·아이패드·다른 PC). */
function JoinDevice() {
  const settings = useSettings()
  const pair = usePairing()
  const [url, setUrl] = useState(settings.serverUrl)
  const [code, setCode] = useState('')
  const connect = async () => {
    const address = withScheme(url)
    setUrl(address)
    updateSettings({ serverUrl: address })
    if (code.trim() && (await pair(code.trim()))) setCode('')
  }
  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault()
        void connect()
      }}
    >
      <h3 className="font-medium">맥 서버 연결</h3>
      {isPlainRemote(withScheme(url) || serverUrl()) && (
        <p role="note" className="text-muted-foreground">
          평문 http 연결이라 같은 와이파이의 다른 사람이 볼 수 있어요. 공용 와이파이에서는 쓰지 말고,
          가능하면 Tailscale을 쓰세요.
        </p>
      )}
      <Input
        aria-label="서버 주소"
        placeholder={serverUrl()}
        value={url}
        onChange={(event) => setUrl(event.target.value)}
      />
      <Input
        aria-label="6자리 코드"
        inputMode="numeric"
        maxLength={6}
        placeholder="맥 화면의 6자리 코드"
        value={code}
        onChange={(event) => setCode(event.target.value)}
      />
      <Button type="submit" size="sm">
        연결
      </Button>
    </form>
  )
}

export default function SettingsSheet({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const settings = useSettings()
  const client = useQueryClient()
  // 연결 전의 폰도 주소가 localhost라, 주소만 보면 맥으로 착각한다.
  const thisComputer = canHostDevices() && isLoopbackUrl(serverUrl())
  const { states, kinds, setState } = useTermStates()
  const health = useQuery({ queryKey: ['health'], queryFn: api.health, retry: false })
  const cloud = health.data?.mode === 'supabase'
  const known = [...states].filter(([, state]) => state === 'known').map(([term]) => term)

  const exportAs = async (format: 'md' | 'csv' | 'anki' | 'json') => {
    const extension = { md: 'md', csv: 'csv', anki: 'txt', json: 'json' }[format]
    try {
      const saved = await saveFile(await api.exportFile(format), `hoverpaper.${extension}`)
      if (saved) toast(saved)
    } catch (error) {
      toast(errorMessage(error))
    }
  }

  const importFile = async (file: File | undefined) => {
    if (!file) return
    try {
      const result = await api.importJson(JSON.parse(await file.text()))
      toast(`논문 ${result.papers}편, 기록 ${result.rows}건을 가져왔어요.`)
      // 목록과 기기 저장소를 바로 다시 채운다.
      await client.invalidateQueries()
      void import('@/sync/engine').then((engine) => engine.syncNow())
    } catch (error) {
      toast(error instanceof SyntaxError ? 'JSON 파일이 아니에요. 내보낸 파일을 골라 주세요.' : errorMessage(error))
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <div className="space-y-4 p-4 text-sm">
          <SheetTitle>설정</SheetTitle>
          <SheetDescription>이 기기에만 저장되는 설정이에요.</SheetDescription>
          <Choice
            label="읽기 모드"
            options={MODE_OPTIONS}
            value={settings.readingMode}
            onChange={(readingMode) => updateSettings({ readingMode })}
          />
          <Choice
            label="설명 난이도"
            options={Object.entries(LEVEL_LABEL) as [Level, string][]}
            value={settings.level}
            onChange={(level) => updateSettings({ level })}
          />
          <Choice
            label="글자 크기"
            options={[['0.9', '작게'], ['1', '보통'], ['1.2', '크게'], ['1.4', '아주 크게']]}
            value={String(settings.fontScale)}
            onChange={(v) => updateSettings({ fontScale: Number(v) })}
          />
          <Choice
            label="본문 글꼴"
            options={[['serif', '명조'], ['sans', '고딕']]}
            value={settings.bodyFont}
            onChange={(bodyFont) => updateSettings({ bodyFont })}
          />
          <Choice
            label="줄 간격"
            options={[['tight', '좁게'], ['normal', '보통'], ['wide', '넓게']]}
            value={settings.lineGap}
            onChange={(lineGap) => updateSettings({ lineGap })}
          />
          <Choice
            label="본문 폭"
            options={[['narrow', '좁게'], ['normal', '보통'], ['wide', '꽉 차게']]}
            value={settings.bodyWidth}
            onChange={(bodyWidth) => updateSettings({ bodyWidth })}
          />
          <Choice
            label="읽어 주는 빠르기"
            options={[['0.75', '천천히'], ['1', '보통'], ['1.25', '빠르게']]}
            value={String(settings.speechRate)}
            onChange={(v) => updateSettings({ speechRate: Number(v) as 0.75 | 1 | 1.25 })}
          />
          <Choice
            label="놀이 낱말 수"
            options={[['3', '3쌍'], ['5', '5쌍'], ['7', '7쌍']]}
            value={String(settings.pairs)}
            onChange={(v) => updateSettings({ pairs: Number(v) as 3 | 5 | 7 })}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Toggle
              variant="outline"
              pressed={settings.allUnderlines}
              onPressedChange={(allUnderlines) => updateSettings({ allUnderlines })}
            >
              반복 낱말도 모두 밑줄
              <span aria-hidden="true" className="font-normal text-muted-foreground">
                {settings.allUnderlines ? '켜짐' : '꺼짐'}
              </span>
            </Toggle>
            <Toggle
              variant="outline"
              pressed={settings.prefetch}
              onPressedChange={(prefetch) => updateSettings({ prefetch })}
            >
              다음 섹션 미리 분석
              <span aria-hidden="true" className="font-normal text-muted-foreground">
                {settings.prefetch ? '켜짐' : '꺼짐'}
              </span>
            </Toggle>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Toggle
              variant="outline"
              pressed={settings.reduceMotion}
              onPressedChange={(reduceMotion) => updateSettings({ reduceMotion })}
            >
              움직임 줄이기
              <span aria-hidden="true" className="font-normal text-muted-foreground">
                {settings.reduceMotion ? '켜짐' : '꺼짐'}
              </span>
            </Toggle>
            <Button size="sm" variant="ghost" onClick={resetLookSettings}>
              화면 설정 처음으로
            </Button>
          </div>
          {canUsePhoneModel() && (
            <>
              <Separator />
              <Suspense fallback={<p role="status">폰 모델 설정을 불러오는 중…</p>}>
                <PhoneModelSettings />
              </Suspense>
              <Separator />
            </>
          )}
          {canUpdate() && <UpdateCheck />}
          <p>
            분석 모델:{' '}
            {health.data ? `${health.data.model} (${health.data.llm_provider})` : '확인할 수 없음'}
          </p>
          {!DEMO && (
            <>
              <Separator />
              {cloud ? (
                <CloudAccount onDone={() => onOpenChange(false)} />
              ) : thisComputer ? (
                <HostDevices />
              ) : null}
              {/* 맥에서 열었을 때는 '연결하러 가기'가 헷갈리지 않게 접어 둔다.
                  클라우드 서버의 웹 화면에서는 서버를 바꿀 일이 없다. */}
              {(!cloud || canChangeServer()) && (
                <details open={!thisComputer && !cloud}>
                  <summary className="cursor-pointer text-muted-foreground">
                    다른 맥 서버에 연결하기
                  </summary>
                  <div className="pt-2">
                    <JoinDevice />
                  </div>
                </details>
              )}
            </>
          )}
          <Separator />
          <div className="space-y-1">
            <h3 className="font-medium">아는 용어 {known.length}개</h3>
            <p className="text-muted-foreground">‘알아’로 고른 말은 본문에 밑줄을 긋지 않아요.</p>
            <ul className="max-h-40 overflow-y-auto">
              {known.map((term) => (
                <li key={term} className="flex items-center justify-between">
                  <span>{term}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void setState(term, kinds.get(term) ?? 'term', 'fuzzy')}
                  >
                    다시 헷갈려
                  </Button>
                </li>
              ))}
            </ul>
          </div>
          <Separator />
          <div className="space-y-2">
            <h3 className="font-medium">내보내기·가져오기</h3>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" onClick={() => void exportAs('md')}>
                마크다운
              </Button>
              <Button size="sm" variant="outline" onClick={() => void exportAs('csv')}>
                CSV
              </Button>
              <Button size="sm" variant="outline" onClick={() => void exportAs('anki')}>
                Anki
              </Button>
              <Button size="sm" variant="outline" onClick={() => void exportAs('json')}>
                전체 JSON
              </Button>
            </div>
            {/* 브라우저 기본 파일 버튼은 영어로 나와서 감추고 우리 버튼으로 연다. */}
            <label className="inline-flex min-h-9 cursor-pointer items-center rounded-lg border px-3 font-medium focus-within:ring-3 focus-within:ring-ring/50 hover:bg-muted">
              JSON 파일에서 가져오기
              <input
                type="file"
                accept="application/json,.json"
                className="sr-only"
                onChange={(event) => {
                  void importFile(event.target.files?.[0])
                  event.target.value = '' // 같은 파일을 다시 고를 수 있게.
                }}
              />
            </label>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}

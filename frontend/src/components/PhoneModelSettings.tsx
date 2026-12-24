/** 설정의 '폰 모델'(안드로이드): 받기 확인 → 진행률 → 켜고 끄기·용량·삭제·점검. */

import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Toggle } from '@/components/ui/toggle'
import { errorMessage } from '@/lib/messages'
import {
  CHECK_WORDS,
  checkPhone,
  type CheckResult,
  clearDownloadError,
  deleteModel,
  downloadModel,
  phoneStorage,
  retryPhoneModel,
  useDownload,
} from '@/lib/phone/model'
import { enoughMemory, gigabytes, PHONE_MODELS, type PhoneChoice } from '@/lib/phone/rules'
import { updateSettings, useSettings } from '@/lib/settings'

type Storage = Awaited<ReturnType<typeof phoneStorage>>

/** 목표: 낱말당 10초 이내, 형식 성공 95% 이상. */
function verdict(result: CheckResult): string {
  const rate = Math.round((result.passed / result.total) * 100)
  const met = result.averageMs <= 10_000 && rate >= 95
  const seconds = (result.averageMs / 1000).toFixed(1)
  return `평균 ${seconds}초 · 형식 성공 ${result.passed}/${result.total}(${rate}%) — ${
    met ? '쓸 만해요.' : '목표(10초 이내, 95% 이상)에 못 미쳐요.'
  }`
}

export default function PhoneModelSettings() {
  const settings = useSettings()
  const download = useDownload()
  const [choice, setChoice] = useState<PhoneChoice>(
    download.state === 'error' ? download.choice : settings.phoneChoice,
  )
  const [storage, setStorage] = useState<Storage | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [checked, setChecked] = useState<number | null>(null)
  const [result, setResult] = useState('')
  const recorded = Boolean(settings.phonePath)
  const stored = recorded ? settings.phoneChoice : choice
  const busy = download.state === 'downloading' || checked !== null

  useEffect(() => {
    let stale = false
    void phoneStorage(stored).then((found) => {
      if (!stale) setStorage(found)
    })
    return () => {
      stale = true
    }
  }, [stored, download.state, settings.phonePath])

  const memory = storage?.memory ?? null
  // 설정에는 받았다고 남았는데 파일이 없으면, 다시 받을 수 있게 안 받은 것으로 본다.
  const downloaded =
    recorded && (storage === null || storage.size === PHONE_MODELS[settings.phoneChoice].bytes)
  const supported = enoughMemory('e2b', memory)
  const model = PHONE_MODELS[choice]

  const check = async () => {
    setResult('')
    setChecked(0)
    try {
      setResult(verdict(await checkPhone(setChecked)))
    } catch (error) {
      toast(errorMessage(error))
    } finally {
      setChecked(null)
    }
  }

  return (
    <section className="space-y-2" aria-labelledby="phone-model">
      <h3 id="phone-model" className="font-medium">
        폰 모델 (맥이 없을 때)
      </h3>
      <p className="text-muted-foreground">
        맥에 연결되지 않을 때 본문에서 낱말을 고르면 폰 안에서 뜻을 만들어요. 고른 낱말은 폰 밖으로
        나가지 않아요. 섹션 전체 분석은 맥에서만 해요.
      </p>
      {!supported && <p role="note">메모리가 8GB보다 적은 기기라 폰 모델을 쓸 수 없어요.</p>}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="모델 고르기">
        {(Object.keys(PHONE_MODELS) as PhoneChoice[]).map((value) => (
          <Button
            key={value}
            size="sm"
            variant={choice === value ? 'default' : 'outline'}
            aria-pressed={choice === value}
            disabled={busy || !enoughMemory(value, memory)}
            onClick={() => {
              setChoice(value)
              setConfirming(false)
              if (download.state === 'error' && download.choice !== value) clearDownloadError()
            }}
          >
            {PHONE_MODELS[value].label} · {gigabytes(PHONE_MODELS[value].bytes)}
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {model.memoryNote}. Google Gemma 4(Apache-2.0)를 Hugging Face에서 받아요.
      </p>

      {download.state === 'downloading' && (
        <div className="space-y-1">
          <p role="status">받는 중 {download.percent}% — 앱을 닫지 말아 주세요.</p>
          <Progress value={download.percent} aria-label="모델 받기" />
        </div>
      )}
      {download.state === 'error' && (
        <div className="space-y-1">
          <p role="alert">
            {PHONE_MODELS[download.choice].label}: {download.message}
          </p>
          <Button size="sm" onClick={() => void downloadModel(download.choice)}>
            다시 시도
          </Button>
        </div>
      )}

      {download.state === 'idle' && (!downloaded || choice !== settings.phoneChoice) && (
        <>
          {confirming ? (
            <div className="space-y-2 rounded-lg border p-3">
              <p>
                {model.label} 파일 {gigabytes(model.bytes)}를 와이파이로 받아요. 받을까요?
              </p>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    setConfirming(false)
                    void downloadModel(choice)
                  }}
                >
                  받기
                </Button>
                <Button size="sm" variant="outline" onClick={() => setConfirming(false)}>
                  취소
                </Button>
              </div>
            </div>
          ) : (
            <Button size="sm" disabled={busy || !supported} onClick={() => setConfirming(true)}>
              {downloaded ? `${model.label}로 바꿔 받기` : '폰 모델 켜기'}
            </Button>
          )}
        </>
      )}

      {downloaded && (
        <div className="flex flex-wrap items-center gap-2">
          <Toggle
            variant="outline"
            pressed={settings.phoneModel}
            onPressedChange={(phoneModel) => {
              if (phoneModel) void retryPhoneModel()
              updateSettings({ phoneModel })
            }}
          >
            폰 모델 쓰기
            <span aria-hidden="true" className="font-normal text-muted-foreground">
              {settings.phoneModel ? '켜짐' : '꺼짐'}
            </span>
          </Toggle>
          <Button
            size="sm"
            variant="outline"
            disabled={busy || !settings.phoneModel}
            onClick={() => void check()}
          >
            폰 모델 점검
          </Button>
        </div>
      )}
      {checked !== null && (
        <p role="status">
          점검 중 {checked}/{CHECK_WORDS.length}
        </p>
      )}
      {result && <p role="status">{result}</p>}
      {storage !== null && storage.size > 0 && download.state !== 'downloading' && (
        <div className="flex flex-wrap items-center gap-2">
          <p>
            {downloaded ? '모델이 차지하는 공간' : '받다 만 파일'} {gigabytes(storage.size)}
          </p>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() =>
              void deleteModel(stored).then(() => {
                setStorage({ ...storage, size: 0 })
                setResult('')
              })
            }
          >
            모델 삭제
          </Button>
        </div>
      )}
    </section>
  )
}

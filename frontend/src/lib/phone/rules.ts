/** 폰 모델의 정해진 값과 판단 규칙(순수 함수). 왜 따로: 플러그인 없이 시험할 수 있게. */

export type PhoneChoice = 'e2b' | 'e4b'

export interface PhoneModel {
  label: string
  file: string
  /**
   * 주소를 커밋에 고정해 크기가 늘 같게(다르면 끊긴 것으로 본다). 최신 파일은 더 새 실행
   * 라이브러리가 필요할 수 있어, 플러그인의 litertlm 0.10.0을 쓴 Google AI Edge Gallery 1.0.11이
   * 고정한 커밋을 쓴다. 플러그인을 올릴 때만 같이 바꾼다.
   */
  url: string
  bytes: number
  /** 기기 전체 메모리가 이보다 작으면 고를 수 없다(커널이 보는 값은 광고 용량보다 작다). */
  minMemory: number
  memoryNote: string
}

const HUB = 'https://huggingface.co/litert-community'

export const PHONE_MODELS: Record<PhoneChoice, PhoneModel> = {
  e2b: {
    label: 'Gemma 4 E2B',
    file: 'gemma-4-E2B-it.litertlm',
    url: `${HUB}/gemma-4-E2B-it-litert-lm/resolve/7fa1d78473894f7e736a21d920c3aa80f950c0db/gemma-4-E2B-it.litertlm`,
    bytes: 2_583_085_056,
    minMemory: 7e9, // 8GB 폰
    memoryNote: '메모리 8GB 이상',
  },
  e4b: {
    label: 'Gemma 4 E4B',
    file: 'gemma-4-E4B-it.litertlm',
    url: `${HUB}/gemma-4-E4B-it-litert-lm/resolve/9695417f248178c63a9f318c6e0c56cb917cb837/gemma-4-E4B-it.litertlm`,
    bytes: 3_654_467_584,
    minMemory: 10e9,
    memoryNote: '메모리 12GB 이상 태블릿',
  },
}

/** 받는 동안 다른 앱이 쓸 자리도 남긴다. */
export const SPARE_BYTES = 500e6

export const gigabytes = (bytes: number): string => `${(bytes / 1e9).toFixed(1)}GB`

/** 메모리를 알 수 없으면(null) 막지 않는다. 모자라면 모델을 올릴 때 실패 문구가 나온다. */
export const enoughMemory = (choice: PhoneChoice, total: number | null): boolean =>
  total === null || total >= PHONE_MODELS[choice].minMemory

export interface Battery {
  /** 0~1. 알 수 없으면 undefined. */
  level?: number
  charging?: boolean
}

export function batteryReason(battery: Battery): string | null {
  if (battery.charging || battery.level === undefined || battery.level >= 0.2) return null
  return '배터리가 20% 아래예요. 충전하면 폰 모델을 다시 써요.'
}

export const SLOW_MS = 15_000
export const REST_MS = 10 * 60_000

/** 발열을 직접 잴 수 없어, 느린 답이 두 번 이어지면 쉰다. */
export interface Pace {
  slow: number
  restUntil: number
}

export function afterAnswer(pace: Pace, ms: number, now: number): Pace {
  if (ms <= SLOW_MS) return { ...pace, slow: 0 }
  if (pace.slow === 0) return { ...pace, slow: 1 }
  return { slow: 0, restUntil: now + REST_MS }
}

export function restReason(pace: Pace, now: number): string | null {
  if (now >= pace.restUntil) return null
  const minutes = Math.ceil((pace.restUntil - now) / 60_000)
  return `답이 느려져서 폰 모델이 ${minutes}분 더 쉬어요.`
}

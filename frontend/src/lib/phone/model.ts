/** 폰 모델의 상태: 받기·지우기·올리기·묻기. 한 번에 하나만 답하게 줄을 세운다. */

import { useSyncExternalStore } from 'react'

import { UserError } from '@/lib/messages'
import * as native from '@/lib/native/llm'
import { getSettings, updateSettings } from '@/lib/settings'

import { parseAnswer, wordPrompt } from './prompt'
import {
  afterAnswer,
  batteryReason,
  gigabytes,
  type Pace,
  PHONE_MODELS,
  type PhoneChoice,
  restReason,
  SLOW_MS,
  SPARE_BYTES,
} from './rules'

/** 화면에 그대로 보여 줄 수 있는 이유. */
export class PhoneError extends UserError {}

const ANSWER_TIMEOUT_MS = 90_000
/** 대화를 닫는 기능이 없어, 이만큼 쓰면 모델을 다시 올려 메모리를 돌려받는다. */
const CHATS_PER_LOAD = 8

let loaded: string | null = null
let chats = 0
let pace: Pace = { slow: 0, restUntil: 0 }
let queue: Promise<unknown> = Promise.resolve()

/* 받기 상태. 설정 창을 닫아도 받기는 이어지므로 화면 밖에 둔다. */

export type Download =
  | { state: 'idle' }
  | { state: 'downloading'; percent: number }
  | { state: 'error'; choice: PhoneChoice; message: string }

let download: Download = { state: 'idle' }
const listeners = new Set<() => void>()

function publish(next: Download): void {
  download = next
  listeners.forEach((listener) => listener())
}

export function useDownload(): Download {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => download,
  )
}

/** 다른 모델을 고르면 앞의 실패 알림을 지워, 크기 확인부터 다시 하게 한다. */
export function clearDownloadError(): void {
  if (download.state === 'error') publish({ state: 'idle' })
}

/** 테스트에서 처음 상태로. */
export function resetPhoneModel(): void {
  loaded = null
  chats = 0
  pace = { slow: 0, restUntil: 0 }
  queue = Promise.resolve()
  publish({ state: 'idle' })
}

const CRASHED =
  "지난번에 폰 모델을 여는 중 앱이 꺼졌어요. 다시 해 보려면 설정에서 '폰 모델 쓰기'를 껐다 켜 주세요."

async function load(path: string): Promise<void> {
  // 없거나 덜 받은 파일을 열면 앱이 꺼질 수 있어 크기부터 본다.
  const { file, bytes } = PHONE_MODELS[getSettings().phoneChoice]
  if ((await native.fileSize(file)) !== bytes) {
    throw new PhoneError('폰 모델 파일이 없어요. 설정에서 다시 받아 주세요.')
  }
  await native.setLoadingMark(path)
  try {
    await native.load(path)
  } catch (error) {
    loaded = null
    throw new PhoneError(`폰 모델을 열지 못했어요: ${reason(error)}`)
  } finally {
    await native.setLoadingMark(null)
  }
  loaded = path
  chats = 0
}

/** 꺼졌던 표시를 지운다. 사용자가 직접 다시 켤 때만. */
export const retryPhoneModel = (): Promise<void> => native.setLoadingMark(null)

async function newChat(path: string): Promise<string> {
  if (loaded !== path || chats >= CHATS_PER_LOAD) await load(path)
  chats += 1
  try {
    return await native.createChat()
  } catch {
    // 대화를 하나만 허용하는 판이면 두 번째가 실패한다. 다시 올리면 앞 대화가 닫힌다.
    await load(path)
    chats += 1
    return native.createChat()
  }
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** 모델을 올리는 시간은 빼고, 답에 걸린 시간만 잰다. */
async function generate(prompt: string): Promise<{ text: string; ms: number }> {
  const chat = await newChat(getSettings().phonePath)
  const started = Date.now()
  try {
    const text = await native.ask(chat, prompt, ANSWER_TIMEOUT_MS)
    return { text, ms: Date.now() - started }
  } catch (error) {
    loaded = null // 남아 있을 수 있는 생성을 버리려고 다음에는 다시 올린다.
    const spent = Date.now() - started
    if (spent > SLOW_MS) pace = afterAnswer(pace, spent, Date.now())
    throw new PhoneError(`폰 모델이 답하지 못했어요: ${reason(error)}`)
  }
}

function inLine<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job)
  queue = run.catch(() => {})
  return run
}

/** 지금 폰 모델에 물어도 되는지. 안 되면 화면에 보일 이유. */
export async function unusableReason(now = Date.now()): Promise<string | null> {
  const { phoneModel, phonePath } = getSettings()
  if (!phoneModel || !phonePath) return '설정에서 폰 모델을 켜 주세요.'
  if ((await native.loadingMark()) === phonePath) return CRASHED
  return restReason(pace, now) ?? batteryReason(await native.battery())
}

/** 형식이 깨지면 한 번만 다시 묻고 그만둔다. */
export function askPhone<T>(prompt: string, parse: (raw: string) => T | null): Promise<T> {
  return inLine(async () => {
    const blocked = await unusableReason()
    if (blocked) throw new PhoneError(blocked)
    for (let attempt = 0; attempt < 2; attempt++) {
      const { text, ms } = await generate(prompt)
      pace = afterAnswer(pace, ms, Date.now())
      const answer = parse(text)
      if (answer) return answer
    }
    throw new PhoneError('폰 모델이 알아볼 수 있는 답을 만들지 못했어요.')
  })
}

export const CHECK_WORDS = [
  'attention', 'gradient', 'overfitting', 'embedding', 'robust',
  'leverage', 'inference', 'transformer', 'regularization', 'baseline',
  'ablation', 'convergence', 'heuristic', 'latent', 'mitigate',
  'token', 'quantization', 'encoder', 'benchmark', 'corpus',
]

export interface CheckResult {
  total: number
  passed: number
  averageMs: number
}

/** 설정의 '폰 모델 점검': 낱말 20개의 평균 응답 시간과 형식 성공 수. 다시 묻기 없이 한 번씩 잰다. */
export function checkPhone(onStep: (done: number) => void): Promise<CheckResult> {
  return inLine(async () => {
    const blocked = await unusableReason()
    if (blocked) throw new PhoneError(blocked)
    let passed = 0
    let spent = 0
    for (const [index, word] of CHECK_WORDS.entries()) {
      const prompt = wordPrompt(word, `We study the ${word} of the model.`)
      const { text, ms } = await generate(prompt)
      spent += ms
      if (parseAnswer(text, 'english')) passed += 1
      onStep(index + 1)
    }
    return { total: CHECK_WORDS.length, passed, averageMs: Math.round(spent / CHECK_WORDS.length) }
  })
}

async function fetchModel(choice: PhoneChoice): Promise<void> {
  const model = PHONE_MODELS[choice]
  if ((await native.connection()) !== 'wifi') {
    throw new PhoneError('와이파이에 연결한 뒤 받아 주세요.')
  }
  const space = await native.deviceMemory()
  if (space && space.freeBytes < model.bytes + SPARE_BYTES) {
    throw new PhoneError(`저장 공간이 부족해요. ${gigabytes(model.bytes + SPARE_BYTES)} 이상 비워 주세요.`)
  }
  const before = getSettings().phoneChoice
  loaded = null
  await native.removeFile(model.file)
  // 2GB가 넘는 파일은 플러그인이 진행률을 안 줘서 파일 크기를 직접 잰다.
  const timer = setInterval(() => {
    void native.fileSize(model.file).then((size) => {
      if (download.state !== 'downloading') return
      publish({ state: 'downloading', percent: Math.min(99, Math.floor((size / model.bytes) * 100)) })
    })
  }, 1000)
  try {
    const path = await native.download(model.url, model.file)
    if ((await native.fileSize(model.file)) !== model.bytes) throw new Error('파일이 덜 받아졌어요')
    await retryPhoneModel()
    updateSettings({ phoneModel: true, phoneChoice: choice, phonePath: path })
    // 둘 다 두면 6GB라, 바꿔 받았으면 앞의 것은 지운다.
    if (before !== choice) await native.removeFile(PHONE_MODELS[before].file)
  } catch (error) {
    await native.removeFile(model.file)
    throw new PhoneError(`받다가 멈췄어요(${reason(error)}). 다시 시도하면 처음부터 받아요.`)
  } finally {
    clearInterval(timer)
  }
}

export async function downloadModel(choice: PhoneChoice): Promise<void> {
  if (download.state === 'downloading') return
  publish({ state: 'downloading', percent: 0 })
  try {
    await fetchModel(choice)
    publish({ state: 'idle' })
  } catch (error) {
    publish({ state: 'error', choice, message: reason(error) })
  }
}

export async function deleteModel(choice: PhoneChoice): Promise<void> {
  await inLine(async () => {
    // 플러그인에 내리는 기능이 없어, 올려 둔 메모리는 앱을 다시 켜거나 다음에 올릴 때 비워진다.
    loaded = null
    await native.removeFile(PHONE_MODELS[choice].file)
    await retryPhoneModel()
    updateSettings({ phoneModel: false, phonePath: '' })
  })
}

/** 저장 공간에서 차지하는 크기와 기기 메모리(모르면 null). */
export async function phoneStorage(choice: PhoneChoice): Promise<{ size: number; memory: number | null }> {
  const [size, space] = await Promise.all([
    native.fileSize(PHONE_MODELS[choice].file),
    native.deviceMemory(),
  ])
  return { size, memory: space?.totalBytes ?? null }
}

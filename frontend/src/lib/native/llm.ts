/** 안드로이드의 폰 모델·배터리·와이파이·저장 공간. 플러그인 호출은 여기서만. */

import { registerPlugin } from '@capacitor/core'
import { Device } from '@capacitor/device'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Network } from '@capacitor/network'
import { CapgoLLM } from '@capgo/capacitor-llm'

/** 앱 안의 작은 플러그인(DeviceMemoryPlugin.java). 공식 Device 플러그인에는 전체 메모리·남은 공간이 없다. */
const DeviceMemory = registerPlugin<{ info(): Promise<{ totalBytes: number; freeBytes: number }> }>(
  'DeviceMemory',
)

export const deviceMemory = () => DeviceMemory.info().catch(() => null)

export async function battery(): Promise<{ level?: number; charging?: boolean }> {
  const info = await Device.getBatteryInfo()
  return { level: info.batteryLevel, charging: info.isCharging }
}

export const connection = async () => (await Network.getStatus()).connectionType

/** 없으면 0. 모델 파일은 앱 전용 저장 공간(filesDir)에 있다. */
export async function fileSize(name: string): Promise<number> {
  try {
    return (await Filesystem.stat({ path: name, directory: Directory.Data })).size
  } catch {
    return 0
  }
}

export async function removeFile(name: string): Promise<void> {
  await Filesystem.deleteFile({ path: name, directory: Directory.Data }).catch(() => {})
}

/** 받은 파일의 경로. 플러그인은 이어받기를 못 해 늘 처음부터 받는다. */
export const download = async (url: string, filename: string): Promise<string> =>
  (await CapgoLLM.downloadModel({ url, filename })).path

const MARK = { path: 'phone-model-loading.txt', directory: Directory.Data }

/**
 * 모델을 여는 중이라는 표시. 맞지 않는 파일이나 메모리 부족이면 앱이 통째로 꺼져(잡을 수 없음)
 * 표시가 남는다. localStorage는 꺼지기 전에 디스크에 안 써질 수 있어 파일로 둔다.
 */
export async function setLoadingMark(path: string | null): Promise<void> {
  if (path === null) await Filesystem.deleteFile(MARK).catch(() => {})
  else await Filesystem.writeFile({ ...MARK, data: path, encoding: Encoding.UTF8 })
}

export async function loadingMark(): Promise<string | null> {
  try {
    const { data } = await Filesystem.readFile({ ...MARK, encoding: Encoding.UTF8 })
    return typeof data === 'string' ? data : null
  } catch {
    return null
  }
}

/**
 * 한 번에 다룰 토큰 수. 1024면 약 128토큰이 넘는 질문(실제 질문은 모두 넘는다)에 답을 못 만든다
 * (DYNAMIC_UPDATE_SLICE 오류). 앱이 켜진 뒤 처음 연 값이 끝까지 가므로 항상 같은 값으로 연다.
 */
const MAX_TOKENS = 2048

/** 모델을 메모리에 올린다. 앞서 올린 모델과 대화는 플러그인이 닫는다. */
export const load = (path: string) =>
  CapgoLLM.setModel({ path, modelType: 'litertlm', maxTokens: MAX_TOKENS, topk: 40, temperature: 0.3 })

export const createChat = async (): Promise<string> => (await CapgoLLM.createChat()).id

/** 답은 조각으로 온다. 끝 신호까지 모아서 돌려준다. */
export async function ask(chatId: string, message: string, timeoutMs: number): Promise<string> {
  let text = ''
  let resolve: (answer: string) => void = () => {}
  let reject: (reason: Error) => void = () => {}
  const done = new Promise<string>((ok, fail) => {
    resolve = ok
    reject = fail
  })
  done.catch(() => {}) // 보내기가 먼저 실패하면 아무도 기다리지 않는다.
  const listeners = await Promise.all([
    CapgoLLM.addListener('textFromAi', (event) => {
      if (event.chatId === chatId) text += event.text
    }),
    CapgoLLM.addListener('aiFinished', (event) => {
      if (event.chatId === chatId) resolve(text)
    }),
    CapgoLLM.addListener('generationError', (event) => {
      if (event.chatId && event.chatId !== chatId) return
      console.warn('폰 모델 실행 오류', event.error) // 긴 내부 메시지는 화면에 내지 않는다.
      reject(new Error('모델을 돌리다 오류가 났어요'))
    }),
  ])
  const timer = setTimeout(() => reject(new Error('답이 너무 오래 걸려요')), timeoutMs)
  try {
    await CapgoLLM.sendMessage({ chatId, message })
    return await done
  } finally {
    clearTimeout(timer)
    await Promise.all(listeners.map((listener) => listener.remove()))
  }
}

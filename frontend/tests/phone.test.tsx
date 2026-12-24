// 무엇: 폰 모델의 순서·전환 규칙과 답 형식 검사. 왜: 기기 없이 플러그인을 목으로 바꿔 확인한다.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import PhoneModelSettings from '@/components/PhoneModelSettings'
import SettingsSheet from '@/components/SettingsSheet'
import { defineWord, explainEasier, type WordQuestion } from '@/lib/phone/define'
import { errorMessage } from '@/lib/messages'
import {
  askPhone,
  checkPhone,
  downloadModel,
  resetPhoneModel,
  retryPhoneModel,
  unusableReason,
} from '@/lib/phone/model'
import { parseAnswer, selectableWord, sentenceAround, wordPrompt } from '@/lib/phone/prompt'
import { afterAnswer, batteryReason, enoughMemory, PHONE_MODELS } from '@/lib/phone/rules'
import { getSettings, resetSettingsCache, updateSettings } from '@/lib/settings'
import type { Term } from '@/lib/types'
import { db } from '@/sync/db'

const device = vi.hoisted(() => {
  const listeners = new Map<string, (event: Record<string, unknown>) => void>()
  const files = new Map<string, number>()
  /** 글 파일(모델 여는 중 표시). */
  const texts = new Map<string, string>()
  const state = {
    battery: { batteryLevel: 0.8, isCharging: false },
    connection: 'wifi',
    memory: 8e9,
    free: 20e9,
    /** 다음에 돌려줄 답들(마지막 것은 계속 쓴다). */
    answers: [] as string[],
    /** 답 한 번에 흐른 것으로 칠 시간. */
    took: 1000,
    downloadedBytes: 0,
    failDownload: false,
  }
  const clock = { now: 0 }
  const llm = {
    setModel: vi.fn(async () => {}),
    createChat: vi.fn(async () => ({ id: 'chat' })),
    sendMessage: vi.fn(async () => {
      const text = state.answers.length > 1 ? state.answers.shift()! : state.answers[0]!
      clock.now += state.took
      listeners.get('textFromAi')?.({ chatId: 'chat', text })
      listeners.get('aiFinished')?.({ chatId: 'chat' })
    }),
    addListener: vi.fn(async (name: string, listener: (event: Record<string, unknown>) => void) => {
      listeners.set(name, listener)
      return { remove: async () => void listeners.delete(name) }
    }),
    downloadModel: vi.fn(async ({ filename }: { url: string; filename: string }) => {
      if (state.failDownload) throw new Error('연결이 끊겼어요')
      files.set(filename, state.downloadedBytes)
      return { path: `/data/files/${filename}` }
    }),
  }
  return { state, files, texts, clock, llm, listeners }
})

vi.mock('@capgo/capacitor-llm', () => ({ CapgoLLM: device.llm }))
vi.mock('@capacitor/core', async (load) => ({
  ...(await load<typeof import('@capacitor/core')>()),
  registerPlugin: () => ({
    info: async () => ({ totalBytes: device.state.memory, freeBytes: device.state.free }),
  }),
}))
vi.mock('@capacitor/device', () => ({
  Device: { getBatteryInfo: async () => device.state.battery },
}))
vi.mock('@capacitor/network', () => ({
  Network: { getStatus: async () => ({ connected: true, connectionType: device.state.connection }) },
}))
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Data: 'DATA', Documents: 'DOCUMENTS' },
  Encoding: { UTF8: 'utf8' },
  Filesystem: {
    stat: async ({ path }: { path: string }) => {
      const size = device.files.get(path)
      if (size === undefined) throw new Error('없음')
      return { size }
    },
    deleteFile: async ({ path }: { path: string }) => {
      device.files.delete(path)
      device.texts.delete(path)
    },
    writeFile: async ({ path, data }: { path: string; data: string }) =>
      void device.texts.set(path, data),
    readFile: async ({ path }: { path: string }) => {
      const data = device.texts.get(path)
      if (data === undefined) throw new Error('없음')
      return { data }
    },
  },
}))

const GOOD = '{"kind":"english","short_def":"튼튼한","example":"a robust method","pronunciation":"로버스트"}'
const question: WordQuestion = {
  paperId: 'p1',
  idx: 0,
  level: 'normal',
  word: 'robust',
  paragraph: 'We propose a robust method. It works.',
  terms: [],
  analyzed: false,
}

beforeEach(async () => {
  Object.assign(device.state, {
    battery: { batteryLevel: 0.8, isCharging: false },
    connection: 'wifi',
    memory: 8e9,
    free: 20e9,
    answers: [GOOD],
    took: 1000,
    downloadedBytes: PHONE_MODELS.e2b.bytes,
    failDownload: false,
  })
  device.files.clear()
  device.texts.clear()
  device.files.set(PHONE_MODELS.e2b.file, PHONE_MODELS.e2b.bytes) // 받아 둔 상태
  device.clock.now = 0
  vi.clearAllMocks()
  vi.spyOn(Date, 'now').mockImplementation(() => 1_800_000_000_000 + device.clock.now)
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
  resetSettingsCache()
  resetPhoneModel()
  await Promise.all([db.phone.clear(), db.pending.clear()])
  updateSettings({ phoneModel: true, phonePath: '/data/files/model.litertlm' })
})

describe('답 형식', () => {
  it('맥 용어와 같은 필드만 받아들이고, 코드 울타리는 벗긴다', () => {
    expect(parseAnswer(`\`\`\`json\n${GOOD}\n\`\`\``, 'term')).toEqual({
      kind: 'english',
      short_def: '튼튼한',
      example: 'a robust method',
      pronunciation: '로버스트',
    })
    expect(parseAnswer('{"short_def":"쉬운 설명"}', 'term')).toMatchObject({
      kind: 'term',
      example: null,
      pronunciation: null,
    })
  })

  it.each([
    ['JSON이 아님', '튼튼하다는 뜻이에요'],
    ['뜻이 없음', '{"kind":"term"}'],
    ['영어 뜻', '{"short_def":"strong"}'],
    ['종류가 다름', '{"kind":"noun","short_def":"튼튼한"}'],
    ['예문이 글이 아님', '{"short_def":"튼튼한","example":["a"]}'],
    ['배열', '["튼튼한"]'],
  ])('%s → 버린다', (_, raw) => {
    expect(parseAnswer(raw, 'term')).toBeNull()
  })

  it('종류 칸에는 앱이 짐작한 값을 미리 넣어, 모델이 고르지 않게 한다', () => {
    expect(wordPrompt('robust', '')).toContain('"kind": "english"')
    expect(wordPrompt('layer normalization', '')).toContain('"kind": "term"')
  })

  it('낱말·짧은 용어만 뜻을 묻고, 낱말이 든 문장을 고른다', () => {
    expect(selectableWord(' “robust,” ')).toBe('robust')
    expect(selectableWord('layer normalization (LN)')).toBe('layer normalization (LN)')
    expect(selectableWord('We propose a very robust method here.')).toBeNull()
    expect(selectableWord('123')).toBeNull()
    expect(sentenceAround(question.paragraph, 'Robust')).toBe('We propose a robust method.')
  })
})

describe('전환 규칙', () => {
  it('저장해 둔 맥 해설이 있으면 폰 모델을 부르지 않는다', async () => {
    const mac = { term: 'Robust', short_def: '맥 뜻' } as Term
    const found = await defineWord({ ...question, terms: [mac], analyzed: true })
    expect(found).toEqual({ term: mac, phone: false })
    expect(device.llm.sendMessage).not.toHaveBeenCalled()
  })

  it('없으면 폰 모델이 답하고, 저장해 두고, 맥이 돌아오면 분석하게 걸어 둔다', async () => {
    const found = await defineWord(question)
    expect(found).toMatchObject({ phone: true, term: { term: 'robust', short_def: '튼튼한' } })
    expect(await db.pending.count()).toBe(1)
    // 두 번째는 저장해 둔 답.
    await defineWord(question)
    expect(device.llm.sendMessage).toHaveBeenCalledTimes(1)
  })

  it('형식이 깨지면 한 번만 다시 묻고, 그래도 안 되면 맥 대기로', async () => {
    device.state.answers = ['엉뚱한 말']
    const found = await defineWord(question)
    expect(found).toHaveProperty('reason')
    expect(device.llm.sendMessage).toHaveBeenCalledTimes(2)
    expect(await db.pending.count()).toBe(1)
    expect(await db.phone.count()).toBe(0)
  })

  it('두 번째 답이 맞으면 그것을 쓴다', async () => {
    device.state.answers = ['{', GOOD]
    expect(await defineWord(question)).toMatchObject({ phone: true })
  })

  it('배터리가 20% 아래고 충전 중이 아니면 쓰지 않는다', async () => {
    device.state.battery = { batteryLevel: 0.19, isCharging: false }
    expect(await defineWord(question)).toEqual({ reason: expect.stringContaining('배터리') })
    expect(device.llm.sendMessage).not.toHaveBeenCalled()
    expect(batteryReason({ level: 0.1, charging: true })).toBeNull()
  })

  it('15초를 넘긴 답이 두 번 이어지면 10분 쉰다', async () => {
    device.state.took = 16_000
    await askPhone('q', (raw) => parseAnswer(raw, 'term'))
    expect(await unusableReason()).toBeNull()
    await askPhone('q', (raw) => parseAnswer(raw, 'term'))
    expect(await unusableReason()).toContain('10분')
    await expect(askPhone('q', (raw) => parseAnswer(raw, 'term'))).rejects.toThrow('쉬어요')
    device.clock.now += 10 * 60_000
    expect(await unusableReason()).toBeNull()
    // 빠른 답이 사이에 끼면 다시 센다.
    expect(afterAnswer({ slow: 1, restUntil: 0 }, 100, 0)).toEqual({ slow: 0, restUntil: 0 })
  })

  it('대화를 하나만 허용하는 판에서는 모델을 다시 올려 새 대화를 만든다', async () => {
    await askPhone('q', (raw) => parseAnswer(raw, 'term'))
    device.llm.createChat.mockRejectedValueOnce(new Error('A session already exists'))
    await askPhone('q', (raw) => parseAnswer(raw, 'term'))
    expect(device.llm.setModel).toHaveBeenCalledTimes(2)
  })

  it('모델을 여는 중 앱이 꺼졌으면 다시 열지 않고, 직접 다시 켜면 시도한다', async () => {
    const mark = 'phone-model-loading.txt'
    // 여는 동안에는 표시가 있고, 정상으로 끝나면 없어진다.
    device.llm.setModel.mockImplementationOnce(async () => {
      expect(device.texts.get(mark)).toBe(getSettings().phonePath)
    })
    await askPhone('q', (raw) => parseAnswer(raw, 'term'))
    expect(device.texts.has(mark)).toBe(false)

    // 앱이 꺼졌다 켜진 상황: 표시가 남아 있다.
    resetPhoneModel()
    device.texts.set(mark, getSettings().phonePath)
    // 점검 버튼의 알림에도 일반 문구가 아니라 이 이유가 나온다.
    expect(errorMessage(await checkPhone(() => {}).catch((e: unknown) => e))).toContain('꺼졌어요')
    expect(await defineWord(question)).toEqual({ reason: expect.stringContaining('꺼졌어요') })
    expect(device.llm.setModel).toHaveBeenCalledTimes(1)
    await retryPhoneModel()
    expect(await unusableReason()).toBeNull()
  })

  it('받았다고 남았지만 파일이 없으면 열지 않고, 다시 받을 수 있게 한다', async () => {
    device.files.clear()
    expect(await defineWord(question)).toEqual({ reason: expect.stringContaining('다시 받아') })
    expect(device.llm.setModel).not.toHaveBeenCalled()
    render(<PhoneModelSettings />)
    expect(await screen.findByRole('button', { name: '폰 모델 켜기' })).toBeEnabled()
  })

  it('꺼 두었거나 아직 안 받았으면 쓰지 않는다', async () => {
    updateSettings({ phonePath: '' })
    expect(await defineWord(question)).toEqual({ reason: expect.stringContaining('설정') })
  })

  it('복습 카드는 맥이 대답하면 맥으로, 아니면 폰 모델로 다시 설명한다', async () => {
    expect(await explainEasier('robust', '강건한')).toEqual({ text: '튼튼한', phone: true })
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const body = String(url).endsWith('/tidy')
          ? { gist: '잘 안 흔들려요.', points: ['조건이 바뀌어도 괜찮아요.'], todos: [] }
          : { status: 'ok' }
        return new Response(JSON.stringify(body), { status: 200 })
      }),
    )
    expect(await explainEasier('robust', '강건한')).toEqual({
      text: '잘 안 흔들려요. 조건이 바뀌어도 괜찮아요.',
      phone: false,
    })
  })
})

describe('받기와 점검', () => {
  beforeEach(() => updateSettings({ phoneModel: false, phonePath: '' }))

  it('와이파이가 아니면 받지 않는다', async () => {
    device.state.connection = 'cellular'
    await downloadModel('e2b')
    expect(device.llm.downloadModel).not.toHaveBeenCalled()
    expect(getSettings().phonePath).toBe('')
  })

  it('저장 공간이 모자라면 받지 않는다', async () => {
    device.state.free = 1e9
    await downloadModel('e2b')
    expect(device.llm.downloadModel).not.toHaveBeenCalled()
  })

  it('덜 받은 파일은 지우고 켜지 않는다', async () => {
    device.state.downloadedBytes = 1000
    await downloadModel('e2b')
    expect(getSettings().phonePath).toBe('')
    expect(device.files.size).toBe(0)
  })

  it('설정: 크기를 보여 주고 한 번 더 확인받은 뒤 받아서 켠다', async () => {
    render(<PhoneModelSettings />)
    fireEvent.click(await screen.findByRole('button', { name: '폰 모델 켜기' }))
    expect(screen.getByText(/2\.6GB를 와이파이로 받아요/)).toBeInTheDocument()
    expect(device.llm.downloadModel).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '받기' }))
    await waitFor(() => expect(getSettings().phoneModel).toBe(true))
    expect(device.llm.downloadModel).toHaveBeenCalledWith({
      url: PHONE_MODELS.e2b.url,
      filename: PHONE_MODELS.e2b.file,
    })
    expect(await screen.findByText(/차지하는 공간 2\.6GB/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '모델 삭제' }))
    await waitFor(() => expect(getSettings().phonePath).toBe(''))
    expect(device.files.size).toBe(0)
  })

  it('설정: 받다가 끊기면 원인과 다시 시도 버튼', async () => {
    device.state.failDownload = true
    await downloadModel('e2b')
    render(<PhoneModelSettings />)
    expect(await screen.findByRole('alert')).toHaveTextContent('연결이 끊겼어요')
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument()
  })

  it('설정: 다시 시도는 지금 쓰는 것이 아니라 실패한 모델을 받는다', async () => {
    device.state.memory = 12e9
    device.files.set(PHONE_MODELS.e2b.file, PHONE_MODELS.e2b.bytes)
    updateSettings({ phoneModel: true, phoneChoice: 'e2b', phonePath: '/data/files/e2b' })
    device.state.failDownload = true
    await downloadModel('e4b')
    device.state.failDownload = false
    device.state.downloadedBytes = PHONE_MODELS.e4b.bytes
    // 설정 창을 닫았다 다시 연 상황.
    render(<PhoneModelSettings />)
    expect(await screen.findByRole('alert')).toHaveTextContent('E4B')
    fireEvent.click(screen.getByRole('button', { name: '다시 시도' }))
    await waitFor(() => expect(getSettings().phoneChoice).toBe('e4b'))
    expect(device.llm.downloadModel).toHaveBeenLastCalledWith({
      url: PHONE_MODELS.e4b.url,
      filename: PHONE_MODELS.e4b.file,
    })
  })

  it('설정: 실패 뒤 다른 모델을 고르면 크기 확인부터 다시 한다', async () => {
    device.state.memory = 12e9
    updateSettings({ phoneModel: false, phonePath: '' })
    device.state.failDownload = true
    await downloadModel('e2b')
    render(<PhoneModelSettings />)
    await screen.findByRole('alert')
    fireEvent.click(await screen.findByRole('button', { name: /E4B/ }))
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '폰 모델 켜기' }))
    expect(screen.getByText(/3\.7GB를 와이파이로 받아요/)).toBeInTheDocument()
    expect(device.llm.downloadModel).toHaveBeenCalledTimes(1)
  })

  it('설정: 메모리가 모자란 기기는 이유를 보여 준다', async () => {
    device.state.memory = 3e9
    render(<PhoneModelSettings />)
    expect(await screen.findByRole('note')).toHaveTextContent('메모리')
    expect(screen.getByRole('button', { name: '폰 모델 켜기' })).toBeDisabled()
    expect(enoughMemory('e4b', 8e9)).toBe(false)
    // 커널이 보는 값: 6GB 폰은 약 5.8e9, 8GB 폰은 약 7.4e9.
    expect(enoughMemory('e2b', 5.8e9)).toBe(false)
    expect(enoughMemory('e2b', 7.4e9)).toBe(true)
  })

  it('점검은 낱말 20개의 평균 시간과 형식 성공 수를 돌려준다', async () => {
    updateSettings({ phoneModel: true, phonePath: '/data/files/model.litertlm' })
    device.state.answers = ['틀린 답', GOOD]
    device.state.took = 2000
    const steps: number[] = []
    const result = await checkPhone((done) => steps.push(done))
    expect(result).toEqual({ total: 20, passed: 19, averageMs: 2000 })
    expect(steps).toHaveLength(20)
    // 메모리를 돌려받으려고 여덟 번마다 다시 올린다.
    expect(device.llm.setModel).toHaveBeenCalledTimes(3)
  })

  it('점검 중 모델이 실패하면 내부 메시지 대신 이유를 설정에 남긴다', async () => {
    updateSettings({ phoneModel: true, phonePath: '/data/files/model.litertlm' })
    device.llm.sendMessage.mockImplementationOnce(async () => {
      const error = 'Status Code: 13. Message: ERROR: [llm_executor.cc:783]'
      device.listeners.get('generationError')?.({ chatId: 'chat', error })
    })
    render(<PhoneModelSettings />)
    fireEvent.click(await screen.findByRole('button', { name: '폰 모델 점검' }))
    expect(
      await screen.findByText('폰 모델이 답하지 못했어요: 모델을 돌리다 오류가 났어요'),
    ).toBeInTheDocument()
  })
})

describe('폰 앱의 설정', () => {
  it('맥 전용 기기 연결 코드는 숨기고, 맥 서버 연결 칸을 펼쳐 둔다', async () => {
    updateSettings({ phonePath: '' })
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SettingsSheet open onOpenChange={() => {}} />
      </QueryClientProvider>,
    )
    expect(await screen.findByRole('button', { name: '폰 모델 켜기' })).toBeInTheDocument()
    expect(screen.queryByText('다른 기기 연결')).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: '서버 주소' })).toBeVisible()
  })
})

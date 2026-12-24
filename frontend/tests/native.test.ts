import { readFileSync } from 'node:fs'

import { describe, expect, it, vi } from 'vitest'

import { MESSAGES } from '@/lib/messages'
import { connect } from '@/lib/native/tauri'

const opened: string[][] = [['/Users/a/Papers/attention.pdf'], []]

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (command: string) =>
    command === 'take_opened_files' ? (opened.shift() ?? []) : new ArrayBuffer(5),
  ),
}))
const tauriEvents = vi.hoisted(() => ({}) as Record<string, (event: { payload: unknown }) => void>)
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(async (name: string, handler: (event: { payload: unknown }) => void) => {
    tauriEvents[name] = handler
    return () => {}
  }),
}))

describe('데스크톱 파일 연결', () => {
  it('실행하면서 열린 파일을 이름과 내용으로 넘긴다', async () => {
    const got = vi.fn()
    await connect(got)
    expect(got).toHaveBeenCalledWith({
      kind: 'file',
      name: 'attention.pdf',
      data: expect.any(ArrayBuffer),
    })
  })

  it('메일 주소는 Rust에 넘겨 연다(웹뷰는 mailto를 못 연다)', async () => {
    const { openMail } = await import('@/lib/native/tauri')
    const { invoke } = await import('@tauri-apps/api/core')
    await openMail('mailto:?subject=a')
    expect(invoke).toHaveBeenCalledWith('open_mail', { url: 'mailto:?subject=a' })
  })

  it('내보내기는 저장이 끝난 결과를 듣고 나서 알린다', async () => {
    const { download } = await import('@/lib/native/tauri')
    const revoke = vi.fn()
    URL.revokeObjectURL = revoke // jsdom에는 없다.
    const link = document.createElement('a')
    link.href = 'blob:test'
    link.download = 'hoverpaper.md'
    let answer: boolean | undefined
    link.click = () => {
      if (answer !== undefined) tauriEvents['download-finished']({ payload: answer })
    }
    answer = true
    expect(await download(link)).toContain('hoverpaper.md 파일로 저장했어요')
    answer = false // 맥이 다운로드 폴더 접근을 거절한 경우
    expect(await download(link)).toContain('저장하지 못했어요')
    expect(revoke).toHaveBeenCalledTimes(2)
    answer = undefined // 허용 창을 아직 누르지 않은 경우: 저장됐다고 하지 않는다.
    expect(await download(link, 10)).toContain('아직 저장이 끝나지 않았어요')
    expect(revoke).toHaveBeenCalledTimes(2)
  })

  it('pdf를 "다음으로 열기"에 올리되 기본 앱은 빼앗지 않는다', () => {
    const conf = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')) as {
      bundle: { fileAssociations: unknown[] }
    }
    expect(conf.bundle.fileAssociations).toContainEqual(
      expect.objectContaining({ ext: ['pdf'], role: 'Viewer', rank: 'Alternate' }),
    )
  })
})

const listeners: Record<string, (event: never) => void> = {}
const deleted: string[] = []
const read: string[] = []
const sizes: Record<string, number> = {}
const written: Record<string, unknown>[] = []
const minimizeApp = vi.fn(async () => {})
const listen = vi.fn(async (name: string, handler: (event: never) => void) => {
  listeners[name] = handler
  return { remove: vi.fn() }
})

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: (name: string, handler: (event: never) => void) => listen(name, handler),
    getLaunchUrl: async () => ({ url: 'content://files/launch' }),
    getInfo: async () => ({ version: '0.1.0' }),
    minimizeApp,
  },
}))
vi.mock('@capacitor/filesystem', () => ({
  Filesystem: {
    readFile: async ({ path }: { path: string }) => {
      if (path === 'content://files/locked') throw new Error('denied')
      read.push(path)
      return { data: btoa('%PDF-1') }
    },
    stat: async ({ path }: { path: string }) => ({ name: 'Attention.pdf', size: sizes[path] ?? 6 }),
    deleteFile: async ({ path }: { path: string }) => void deleted.push(path),
    writeFile: async (options: Record<string, unknown>) => void written.push(options),
  },
  Directory: { Documents: 'DOCUMENTS' },
  Encoding: { UTF8: 'utf8' },
}))
vi.mock('@capgo/capacitor-share-target', () => ({
  CapacitorShareTarget: {
    addListener: (name: string, handler: (event: never) => void) => listen(name, handler),
  },
}))

describe('안드로이드 열기·공유', () => {
  it('앱으로 연 content 주소와 공유한 PDF·링크를 넘기고, 공유 사본만 지운다', async () => {
    const { connect: connectAndroid } = await import('@/lib/native/capacitor')
    const got = vi.fn()
    await connectAndroid(got)
    await vi.waitFor(() => expect(got).toHaveBeenCalledTimes(1))
    expect(got.mock.calls[0][0]).toMatchObject({ kind: 'file', name: 'Attention.pdf' })
    expect(new TextDecoder().decode(got.mock.calls[0][0].data as ArrayBuffer)).toBe('%PDF-1')

    // 실행할 때의 주소가 이벤트로 한 번 더 와도 다시 열지 않는다.
    listeners.appUrlOpen({ url: 'content://files/launch' } as never)
    const copy = '/data/cache/shared_files/share-1.tmp'
    listeners.shareReceived({ title: '', texts: [], files: [{ uri: copy, name: 'p' }] } as never)
    await vi.waitFor(() => expect(got).toHaveBeenCalledTimes(2))
    listeners.shareReceived({ title: '', texts: ['arxiv.org/abs/2106.09685'], files: [] } as never)
    await vi.waitFor(() => expect(got).toHaveBeenCalledTimes(3))
    expect(got.mock.calls[2][0]).toEqual({ kind: 'text', text: ' arxiv.org/abs/2106.09685' })
    expect(deleted).toEqual([`file://${copy}`])
    expect(read).toEqual(['content://files/launch', `file://${copy}`])

    // 너무 큰 파일은 읽지 않고, 못 읽은 파일은 까닭을 알린다.
    sizes['content://files/huge'] = 31 * 1024 * 1024
    listeners.appUrlOpen({ url: 'content://files/huge' } as never)
    await vi.waitFor(() => expect(got).toHaveBeenCalledTimes(4))
    expect(got.mock.calls[3][0]).toEqual({ kind: 'error', message: MESSAGES.TOO_LARGE })
    listeners.appUrlOpen({ url: 'content://files/locked' } as never)
    await vi.waitFor(() => expect(got).toHaveBeenCalledTimes(5))
    expect(got.mock.calls[4][0]).toMatchObject({ kind: 'error' })
    expect(read).toHaveLength(2)
  })

  it('PDF 열기·공유를 등록하고, http 평문 통신은 debug 빌드에만 연다', () => {
    const main = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8')
    const filters = main.split('<intent-filter>').slice(1)
    const has = (...words: string[]) => filters.some((f) => words.every((w) => f.includes(w)))
    expect(has('action.VIEW', 'application/pdf', 'android:scheme="content"')).toBe(true)
    expect(has('action.SEND', 'application/pdf', 'text/plain')).toBe(true)
    expect(main).not.toContain('usesCleartextTraffic')
    const debug = readFileSync('android/app/src/debug/AndroidManifest.xml', 'utf8')
    expect(debug).toContain('android:usesCleartextTraffic="true"')
  })

  it('뒤로 가기는 열린 창부터 닫고, 그다음 앞 화면, 처음 화면에서는 앱을 뒤로 보낸다', async () => {
    const { connect: connectAndroid } = await import('@/lib/native/capacitor')
    await connectAndroid(vi.fn())
    const back = vi.spyOn(history, 'back').mockImplementation(() => {})
    const keys: string[] = []
    const record = (event: KeyboardEvent) => keys.push(event.key)
    document.addEventListener('keydown', record)
    document.body.innerHTML = '<div role="dialog" data-state="open"></div>'
    listeners.backButton({ canGoBack: true } as never)
    expect([keys, back.mock.calls.length]).toEqual([['Escape'], 0])
    document.body.innerHTML = ''
    listeners.backButton({ canGoBack: true } as never)
    expect(back).toHaveBeenCalledTimes(1)
    listeners.backButton({ canGoBack: false } as never)
    expect(minimizeApp).toHaveBeenCalledTimes(1)
    document.removeEventListener('keydown', record)
    back.mockRestore()
  })

  it('내보낸 파일은 문서/HoverPaper에 현지 시각 이름으로 쓴다', async () => {
    const { saveFile } = await import('@/lib/native/capacitor')
    const blob = { text: async () => '# 단어' } as Blob
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 0, 2, 3, 4, 5))
    const message = await saveFile(blob, 'hoverpaper.md')
    vi.useRealTimers()
    const file = written[0].path as string
    expect(file).toBe('HoverPaper/hoverpaper-20260102030405.md')
    expect(written[0]).toMatchObject({ data: '# 단어', directory: 'DOCUMENTS', encoding: 'utf8', recursive: true })
    expect(message).toContain(file.split('/')[1])
    const main = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8')
    expect(main).toContain('android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29"')
  })

  it('버전은 숫자로 비교한다', async () => {
    const { isNewer } = await import('@/lib/version')
    expect(isNewer('0.10.0', '0.9.9')).toBe(true)
    expect(isNewer('1.0.0', '1.0.0')).toBe(false)
    expect(isNewer('0.1.0', '1.0')).toBe(false)
  })
})

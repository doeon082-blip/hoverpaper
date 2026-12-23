/** 안드로이드: 파일 앱의 "앱으로 열기"(VIEW)와 "공유"(SEND)로 들어온 PDF·링크. */

import { App } from '@capacitor/app'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { CapacitorShareTarget } from '@capgo/capacitor-share-target'

import { api } from '@/lib/api'
import { MAX_PDF_BYTES } from '@/lib/arxiv'
import type { Incoming } from '@/lib/incoming'
import { MESSAGES } from '@/lib/messages'
import type { AppUpdate } from '@/lib/platform'
import { isNewer } from '@/lib/version'

/** 문서/HoverPaper에 쓴다. 앞서 내보낸 것과 겹치지 않게 시각을 붙인다(내보내는 것은 모두 글). */
export async function saveFile(blob: Blob, name: string): Promise<string> {
  const dot = name.lastIndexOf('.')
  // toISOString은 UTC라 한국에서는 하루 전으로 보일 수 있어 현지 시각으로 옮겨 적는다.
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
  const stamp = local.toISOString().replace(/\D/g, '').slice(0, 14)
  const file = `${name.slice(0, dot)}-${stamp}${name.slice(dot)}`
  await Filesystem.writeFile({
    path: `HoverPaper/${file}`,
    data: await blob.text(),
    directory: Directory.Documents,
    encoding: Encoding.UTF8,
    recursive: true,
  })
  return `문서 › HoverPaper 폴더에 ${file} 파일로 저장했어요.`
}

/** content 주소는 나중에 권한이 없어질 수 있어 받자마자 내용을 읽는다. */
async function readFile(uri: string): Promise<ArrayBuffer> {
  const { data } = await Filesystem.readFile({ path: uri })
  if (typeof data !== 'string') return data.arrayBuffer()
  const binary = atob(data)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

/** content 주소의 끝은 번호일 때가 많아, 파일 정보의 이름이 없을 때만 쓴다. */
function nameFrom(uri: string): string {
  const last = decodeURIComponent(uri.split('/').pop() ?? '')
  return /\.pdf$/i.test(last) ? last : '받은 문서.pdf'
}

export async function connect(onItem: (item: Incoming) => void): Promise<() => void> {
  const open = async (uri: string, name?: string) => {
    // 크기를 먼저 본다. 큰 파일을 통째로 옮기면 앱이 꺼질 수 있다. 정보를 안 주는 앱도 있다.
    const info = await Filesystem.stat({ path: uri }).catch(() => null)
    if (info && info.size > MAX_PDF_BYTES) {
      onItem({ kind: 'error', message: MESSAGES.TOO_LARGE })
      return
    }
    try {
      const data = await readFile(uri)
      onItem({ kind: 'file', name: name || info?.name || nameFrom(uri), data })
    } catch {
      onItem({ kind: 'error', message: '파일을 읽지 못했어요. 파일 앱에서 다시 열어 주세요.' })
    }
  }
  const isFile = (url: string) => /^(content|file):/i.test(url)

  // 뒤로 가기: 열린 창부터 닫고, 그다음 앞 화면, 처음 화면에서는 앱을 뒤로 보낸다(기본은 아무 일도 안 함).
  const back = await App.addListener('backButton', ({ canGoBack }) => {
    if (document.querySelector('[role="dialog"][data-state="open"]')) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    } else if (canGoBack) history.back()
    else void App.minimizeApp()
  })

  const launch = (await App.getLaunchUrl())?.url
  // 실행할 때의 주소는 이벤트로 한 번 더 올 수 있다.
  let repeated = launch
  const opened = await App.addListener('appUrlOpen', ({ url }) => {
    const duplicate = url === repeated
    repeated = undefined
    if (!duplicate && isFile(url)) void open(url)
  })
  const shared = await CapacitorShareTarget.addListener('shareReceived', (event) => {
    void (async () => {
      for (const file of event.files ?? []) {
        // 안드로이드는 사본의 경로만 줘서 file:// 주소로 바꿔 읽는다.
        const uri = file.uri.startsWith('/') ? `file://${file.uri}` : file.uri
        await open(uri, file.name)
        // 플러그인이 캐시에 만든 사본만 지운다.
        if (uri.includes('/shared_files/')) {
          await Filesystem.deleteFile({ path: uri }).catch(() => {})
        }
      }
      const text = [event.title, ...(event.texts ?? [])].join(' ')
      if (!event.files?.length && text.trim()) onItem({ kind: 'text', text })
    })()
  })
  if (launch && isFile(launch)) void open(launch)

  return () => {
    void back.remove()
    void opened.remove()
    void shared.remove()
  }
}

/** 맥에 둔 APK가 더 새 버전이면 브라우저로 받는다. 설치는 안드로이드 화면에서 사람이 누른다. */
export async function checkUpdate(): Promise<AppUpdate | null> {
  const latest = await api.androidUpdate()
  if (!latest) return null
  const { version } = await App.getInfo()
  if (!isNewer(latest.version, version)) return null
  return {
    version: latest.version,
    install: async () => {
      window.open(latest.url, '_blank')
    },
  }
}

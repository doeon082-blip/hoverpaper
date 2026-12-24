/** 데스크톱: "다음으로 열기"·더블클릭으로 들어온 PDF. 경로는 Rust가 모아 두고 여기서 가져간다. */

import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { relaunch } from '@tauri-apps/plugin-process'
import { check } from '@tauri-apps/plugin-updater'

import type { Incoming } from '@/lib/incoming'
import type { AppUpdate } from '@/lib/platform'

export async function connect(onItem: (item: Incoming) => void): Promise<() => void> {
  const take = async () => {
    for (const path of await invoke<string[]>('take_opened_files')) {
      try {
        const data = await invoke<ArrayBuffer>('read_pdf', { path })
        const name = path.split(/[\\/]/).pop() || 'document.pdf'
        onItem({ kind: 'file', name, data })
      } catch (error) {
        // Rust가 돌려준 문장을 그대로 보여 주고, 다음 파일은 계속 연다.
        const message = typeof error === 'string' ? error : '파일을 읽지 못했어요.'
        onItem({ kind: 'error', message })
      }
    }
  }
  // 먼저 듣고 가져가야 그 사이에 연 파일을 놓치지 않는다.
  const stop = await listen('opened-files', () => void take())
  await take()
  return stop
}

export async function openMail(url: string): Promise<void> {
  await invoke('open_mail', { url })
}

/**
 * 링크를 눌러 내려받고 끝난 결과를 문장으로 돌려준다. 맥은 다운로드 폴더에 처음 쓸 때 허용을
 * 묻고 거절하면 저장이 안 되므로, 결과를 듣기 전에는 "저장했어요"라고 하지 않는다.
 */
export async function download(link: HTMLAnchorElement, timeoutMs = 120_000): Promise<string> {
  let finish: (success: boolean | null) => void = () => {}
  const finished = new Promise<boolean | null>((resolve) => (finish = resolve))
  // 먼저 듣고 눌러야 금방 끝나는 저장을 놓치지 않는다.
  const stop = await listen<boolean>('download-finished', (event) => finish(event.payload))
  const timer = setTimeout(() => finish(null), timeoutMs)
  link.click()
  const success = await finished
  clearTimeout(timer)
  stop()
  // 답을 못 들었으면 아직 저장 중일 수 있어 주소를 남겨 둔다.
  if (success === null) return '아직 저장이 끝나지 않았어요. 폴더 접근을 묻는 창이 있으면 허용해 주세요.'
  URL.revokeObjectURL(link.href)
  return success
    ? `다운로드 폴더에 ${link.download} 파일로 저장했어요.`
    : '저장하지 못했어요. 앱이 다운로드 폴더를 쓸 수 있게 해 주세요(맥: 시스템 설정 > 개인정보 보호 및 보안 > 파일 및 폴더).'
}

/** 맥 서버의 /updates/latest.json을 보고 서명이 맞는 새 버전만 설치한다. */
export async function checkUpdate(): Promise<AppUpdate | null> {
  const update = await check()
  if (!update) return null
  return {
    version: update.version,
    install: async () => {
      await update.downloadAndInstall()
      await relaunch()
    },
  }
}

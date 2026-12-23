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

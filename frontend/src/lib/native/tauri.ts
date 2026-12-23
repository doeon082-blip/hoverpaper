/** 데스크톱: "다음으로 열기"·더블클릭으로 들어온 PDF. 경로는 Rust가 모아 두고 여기서 가져간다. */

import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

import type { Incoming } from '@/lib/incoming'

export async function connect(onItem: (item: Incoming) => void): Promise<() => void> {
  const take = async () => {
    for (const path of await invoke<string[]>('take_opened_files')) {
      const data = await invoke<ArrayBuffer>('read_pdf', { path })
      const name = path.split(/[\\/]/).pop() || 'document.pdf'
      onItem({ kind: 'file', name, data })
    }
  }
  // 먼저 듣고 가져가야 그 사이에 연 파일을 놓치지 않는다.
  const stop = await listen('opened-files', () => void take())
  await take()
  return stop
}

/** 앱 밖에서 들어온 PDF·링크(다음으로 열기, 공유, 끌어다 놓기)를 받아 그 논문을 연다. */

import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import type { Incoming } from '@/lib/incoming'
import { errorMessage } from '@/lib/messages'
import { connectNative } from '@/lib/platform'

/** sync/uploads.ts의 이벤트 이름. 첫 화면에 Dexie를 끌어오지 않으려고 글자로 적는다. */
const UPLOADED = 'hp:uploaded'
const UPLOAD_FAILED = 'hp:upload-failed'

async function open(item: Incoming, go: (path: string) => void): Promise<void> {
  const { toast } = await import('sonner')
  const waiting = toast.loading('여는 중…', { description: '처음 여는 PDF는 1분쯤 걸려요.' })
  try {
    const { openIncoming } = await import('@/lib/incoming')
    go(`/papers/${await openIncoming(item)}`)
    toast.dismiss(waiting)
  } catch (error) {
    // 우리가 만든 안내 문장은 그대로, 서버 오류는 문구표를 따른다.
    const message = error instanceof Error && error.name === 'Error' ? error.message : null
    // 같은 알림을 바꿔 쓰므로 설명을 비우지 않으면 '1분쯤 걸려요'가 오류 밑에 남는다.
    toast.error(message ?? errorMessage(error), { id: waiting, description: undefined })
  }
}

export function NativeBridge() {
  const navigate = useNavigate()
  const location = useLocation()
  // 구독은 한 번만 하고, 이벤트 때의 주소와 이동 함수는 ref로 본다. navigate는 주소가 바뀔 때마다
  // 새로 만들어져서, 의존값에 넣으면 다시 연결되며 '다음으로 열기'로 연 파일을 또 열었다.
  const path = useRef(location.pathname)
  const router = useRef(navigate)
  useEffect(() => {
    path.current = location.pathname
    router.current = navigate
  }, [location.pathname, navigate])

  useEffect(() => {
    const go = (to: string) => void router.current(to)
    let cancelled = false
    let stop = () => {}
    void connectNative((item) => void open(item, go)).then((disconnect) => {
      if (cancelled) disconnect()
      else stop = disconnect
    })

    const over = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
    }
    const drop = (event: DragEvent) => {
      const file = event.dataTransfer?.files[0]
      // 논문 추가 창의 놓기 영역이 이미 받았으면 건드리지 않는다.
      if (!file || event.defaultPrevented) return
      event.preventDefault()
      void file.arrayBuffer().then((data) => open({ kind: 'file', name: file.name, data }, go))
    }
    // 올리기가 끝나면 보고 있던 임시 주소를 서버 번호로 바꾼다.
    const uploaded = (event: Event) => {
      const { from, to } = (event as CustomEvent<{ from: string; to: string }>).detail
      if (path.current === `/papers/${from}`) void router.current(`/papers/${to}`, { replace: true })
    }
    const failed = (event: Event) => {
      const message = (event as CustomEvent<string>).detail
      void import('sonner').then(({ toast }) =>
        toast.error(message, { description: '원본과 필기는 이 기기에 남아 있어요.' }),
      )
    }
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    window.addEventListener(UPLOADED, uploaded)
    window.addEventListener(UPLOAD_FAILED, failed)
    return () => {
      cancelled = true
      stop()
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
      window.removeEventListener(UPLOADED, uploaded)
      window.removeEventListener(UPLOAD_FAILED, failed)
    }
  }, [])

  return null
}

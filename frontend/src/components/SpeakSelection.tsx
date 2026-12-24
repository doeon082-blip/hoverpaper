/** 어느 화면에서든 글을 고르면 '듣기' 버튼이 뜬다. 읽는 동안에는 멈추기 버튼이 된다. */

import { Square, Volume2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { canSpeak, speak, stopSpeaking, useSpeaking } from '@/lib/speak'

export function SpeakSelection() {
  const [picked, setPicked] = useState('')
  const speaking = useSpeaking()
  const { pathname } = useLocation()

  // 다른 화면으로 가면 읽기를 멈춘다.
  useEffect(() => stopSpeaking, [pathname])
  useEffect(() => {
    const update = () => setPicked(window.getSelection()?.toString().trim() ?? '')
    document.addEventListener('selectionchange', update)
    return () => document.removeEventListener('selectionchange', update)
  }, [])

  const on = speaking !== null
  if (!canSpeak() || (!picked && !on)) return null
  return (
    <Button
      type="button"
      variant="secondary"
      // 좁은 화면에서는 읽기 화면의 아래 메뉴(분석·용어·다음)를 가리지 않게 그 위에 띄운다.
      // 넓은 화면에서는 왼쪽 아래에 둔다. 오른쪽 아래는 용어 카드의 단추를 가린다.
      className="fixed right-4 bottom-20 z-50 min-h-11 border-sheet-line shadow-md lg:right-auto lg:bottom-4 lg:left-4"
      // 누르는 순간 선택이 풀리지 않게 기본 동작을 막는다.
      onPointerDown={(event) => event.preventDefault()}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => (on ? stopSpeaking() : speak(picked))}
    >
      {on ? <Square aria-hidden /> : <Volume2 aria-hidden />}
      {on ? '읽기 멈추기' : '고른 글 듣기'}
    </Button>
  )
}

/** 누르면 읽어 주고, 읽는 중에 다시 누르면 멈춘다. 음성 합성이 없는 곳에서는 보이지 않는다. */

import { Square, Volume2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { canSpeak, speak, stopSpeaking, useSpeaking } from '@/lib/speak'

export function SpeakButton({
  text,
  label,
  caption,
}: {
  text: string
  /** 화면 읽기 프로그램이 읽는 이름. */
  label: string
  /** 버튼에 보이는 글(없으면 아이콘만). */
  caption?: string
}) {
  const speaking = useSpeaking()
  if (!canSpeak() || !text.trim()) return null
  const on = speaking === text
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="min-h-9 min-w-9"
      aria-label={on ? '읽기 멈추기' : label}
      onClick={() => (on ? stopSpeaking() : speak(text))}
    >
      {on ? <Square aria-hidden /> : <Volume2 aria-hidden />}
      {caption && <span>{on ? '멈추기' : caption}</span>}
    </Button>
  )
}

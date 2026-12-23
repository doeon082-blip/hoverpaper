/** 브라우저 음성 인식(Web Speech API). 되는 브라우저에서만 마이크 버튼을 보여 준다. */

interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: RecognitionEvent) => void) | null
  onend: (() => void) | null
  onerror: (() => void) | null
  start: () => void
  stop: () => void
}

interface RecognitionEvent {
  resultIndex: number
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>
}

type Constructor = new () => Recognition

function constructor(): Constructor | null {
  const scope = globalThis as unknown as {
    SpeechRecognition?: Constructor
    webkitSpeechRecognition?: Constructor
  }
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null
}

export const canDictate = (): boolean => constructor() !== null

/** 받아쓰기를 시작하고 멈추는 함수를 돌려준다. 다 된 문장만 onText로 넘긴다. */
export function dictate(onText: (text: string) => void, onEnd: () => void): () => void {
  const Speech = constructor()
  if (!Speech) return () => {}
  const recognition = new Speech()
  recognition.lang = 'ko-KR'
  recognition.continuous = true
  recognition.interimResults = false
  recognition.onresult = (event) => {
    for (let i = event.resultIndex; i < event.results.length; i++) {
      if (event.results[i].isFinal) onText(event.results[i][0].transcript.trim())
    }
  }
  recognition.onend = onEnd
  recognition.onerror = onEnd
  recognition.start()
  return () => recognition.stop()
}

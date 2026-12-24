/** 글 읽어 주기. 브라우저의 음성 합성을 쓰고, 안드로이드 앱만 네이티브 플러그인을 쓴다. */

import { useSyncExternalStore } from 'react'

import { nativeSpeech } from '@/lib/platform'
import { getSettings } from '@/lib/settings'

export type VoiceLang = 'ko-KR' | 'en-US'

const MAX_CHUNK = 180
const PREFERRED_VOICES = /Samantha|Yuna|Zira|Heami|Alex\b/

export const languageOf = (text: string): VoiceLang => (/[가-힣]/.test(text) ? 'ko-KR' : 'en-US')

/** 긴 글은 문장으로 나눈다. 길게 맡기면 도중에 끊기는 브라우저가 있고, 문장마다 언어를 고를 수 있다. */
export function chunks(text: string): string[] {
  const out: string[] = []
  for (const sentence of text.split(/(?<=[.!?。])\s+|\n+/)) {
    let line = ''
    for (const word of sentence.split(/\s+/).filter(Boolean)) {
      if (line && line.length + word.length + 1 > MAX_CHUNK) {
        out.push(line)
        line = word
      } else {
        line = line ? `${line} ${word}` : word
      }
    }
    if (line) out.push(line)
  }
  return out
}

/** 마크다운에서 소리 내어 읽을 글만. 읽을 수 없는 수식·표 선·링크 주소·인용 번호는 뺀다. */
export function speakable(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\\\$/g, '\uE000') // 글자로서의 $는 잠시 치워 둔다.
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    // 짧은 변수 이름만 읽는다.
    .replace(/\$([^$\n]*)\$/g, (_, body: string) => (/^[A-Za-z0-9 ]{1,12}$/.test(body) ? body : ' '))
    .replace(/\uE000/g, '$')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\s*\[\d{1,3}(?:\s*[,–-]\s*\d{1,3})*\]/g, '')
    .replace(/<\/?[a-z][^>]*>/gi, ' ')
    .replace(/^\s*\|?[\s:|-]{3,}\|?\s*$/gm, ' ')
    // 표 선을 먼저 지운다. 첫 칸이 '#'인 줄이 제목으로 남지 않게.
    .replace(/\|/g, ' ')
    .replace(/^\s*(?:#{1,6}|>)\s*/gm, '')
    .replace(/[*_`]+/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
}

let speaking: string | null = null
let turn = 0
const listeners = new Set<() => void>()

function publish(next: string | null): void {
  speaking = next
  for (const listener of listeners) listener()
}

/** 지금 읽고 있는 글(없으면 null). */
export function useSpeaking(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => speaking,
  )
}

export function canSpeak(): boolean {
  if (nativeSpeech()) return true
  if (!('speechSynthesis' in globalThis) || !('SpeechSynthesisUtterance' in globalThis)) return false
  globalThis.speechSynthesis.getVoices() // 목소리 목록을 미리 불러 둔다.
  return true
}

export function stopSpeaking(): void {
  turn += 1
  if (speaking === null) return
  const native = nativeSpeech()
  if (native) void native().then((voice) => voice.hush())
  else globalThis.speechSynthesis.cancel()
  publish(null)
}

/** 기기에 든 목소리를 먼저 쓴다. 원격 목소리는 읽는 글이 브라우저 회사 서버로 간다. */
function localVoice(voices: SpeechSynthesisVoice[], lang: VoiceLang): SpeechSynthesisVoice | null {
  const local = voices.filter((v) => v.localService && v.lang.replace('_', '-') === lang)
  return (
    local.find((v) => PREFERRED_VOICES.test(v.name)) ?? local.find((v) => v.default) ?? local[0] ?? null
  )
}

// 영어는 조금 천천히. 설정의 빠르기를 곱한다.
const rateOf = (lang: VoiceLang): number =>
  (lang === 'en-US' ? 0.9 : 1) * getSettings().speechRate

export function speak(text: string): void {
  stopSpeaking()
  const parts = chunks(text)
  if (parts.length === 0 || !canSpeak()) return
  const mine = turn
  const done = () => {
    if (mine === turn) publish(null)
  }
  publish(text)

  const native = nativeSpeech()
  if (native) {
    const run = async () => {
      const voice = await native()
      for (const part of parts) {
        if (mine !== turn) return
        const lang = languageOf(part)
        await voice.say(part, lang, rateOf(lang))
      }
    }
    void run().then(done, done)
    return
  }
  // 누른 그 순간에 모두 맡겨야 한다(iOS는 나중에 부르면 소리가 안 난다).
  const synth = globalThis.speechSynthesis
  const voices = synth.getVoices()
  parts.forEach((part, i) => {
    const utterance = new SpeechSynthesisUtterance(part)
    const lang = languageOf(part)
    utterance.lang = lang
    utterance.rate = rateOf(lang)
    const voice = localVoice(voices, lang)
    if (voice) utterance.voice = voice
    utterance.onerror = done
    if (i === parts.length - 1) utterance.onend = done
    synth.speak(utterance)
  })
}

/** 안드로이드 기기의 음성 합성(TTS) 엔진을 플러그인으로 부른다. */

import { TextToSpeech } from '@capacitor-community/text-to-speech'

export const say = (text: string, lang: string, rate: number): Promise<void> =>
  TextToSpeech.speak({ text, lang, rate })

export const hush = (): Promise<void> => TextToSpeech.stop()

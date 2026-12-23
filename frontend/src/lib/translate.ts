/** 번역: 설치판은 더 자연스러운 맥의 로컬 모델을 먼저, 안 되면(체험판·맥 꺼짐) 브라우저 번역기. */

import { api } from '@/lib/api'
import { DEMO } from '@/lib/platform'
import { head } from '@/lib/text'

export type Target = 'ko' | 'en'

interface BrowserTranslator {
  availability: (o: { sourceLanguage: string; targetLanguage: string }) => Promise<string>
  create: (o: { sourceLanguage: string; targetLanguage: string }) => Promise<{
    translate: (text: string) => Promise<string>
    destroy?: () => void
  }>
}

const CHUNK = 1500
/** 이보다 긴 글은 앞부분만 옮긴다. */
export const MAX_TRANSLATE = 20_000

/** 한글이 많으면 영어로, 아니면 한국어로. */
export function targetFor(text: string): Target {
  const letters = text.match(/[A-Za-z가-힣]/g) ?? []
  const hangul = letters.filter((c) => c >= '가').length
  return hangul > letters.length * 0.3 ? 'en' : 'ko'
}

/** 문단을 지키면서 모델이 한 번에 옮길 만한 크기로 묶는다. 긴 문단은 문장에서 자른다. */
export function pieces(text: string, size = CHUNK): string[] {
  const out: string[] = []
  let current = ''
  const units = text.split('\n').flatMap((line) =>
    line.length <= size
      ? [line]
      : (line.match(new RegExp(`[\\s\\S]{1,${size}}(?:(?<=[.!?。])|$|(?=\\s))|[\\s\\S]{1,${size}}`, 'gu')) ??
        [line]),
  )
  for (const unit of units) {
    if (current && current.length + unit.length + 1 > size) {
      out.push(current)
      current = unit
    } else {
      current = current ? `${current}\n${unit}` : unit
    }
  }
  if (current) out.push(current)
  return out.filter((piece) => piece.trim())
}

async function browserTranslator(target: Target) {
  const factory = (globalThis as { Translator?: BrowserTranslator }).Translator
  if (!factory) return null
  const pair = { sourceLanguage: target === 'ko' ? 'en' : 'ko', targetLanguage: target }
  try {
    return (await factory.availability(pair)) === 'unavailable' ? null : await factory.create(pair)
  } catch {
    return null // 막혀 있으면 로컬 모델로.
  }
}

export class NoTranslator extends Error {}

/** 조각마다 옮기며 지금까지의 결과를 알려 준다. */
export async function translateText(
  text: string,
  target: Target,
  onProgress: (translated: string, done: number, total: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  const parts = pieces(head(text, MAX_TRANSLATE))
  let local = DEMO ? await browserTranslator(target) : null
  if (DEMO && !local) throw new NoTranslator()
  const done: string[] = []
  try {
    for (const part of parts) {
      if (signal?.aborted) return
      let byModel = false
      if (!local) {
        try {
          const previous = [...(done.at(-1) ?? '')].slice(-600).join('')
          done.push((await api.translate(part, target, previous, signal)).translation)
          byModel = true
        } catch (error) {
          if (signal?.aborted || !(local = await browserTranslator(target))) throw error
        }
      }
      if (!byModel && local) done.push(await local.translate(part))
      onProgress(done.join('\n'), done.length, parts.length)
    }
  } finally {
    local?.destroy?.()
  }
}

/** 결과에만 있는 숫자. 번역·정리에서 숫자가 바뀌었는지 알려 주려고 본다. */
export function strangeNumbers(source: string, result: string): string[] {
  const numbers = (text: string) =>
    (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => n.replace(/,/g, ''))
  const known = new Set(numbers(source))
  return [...new Set(numbers(result).filter((n) => !known.has(n)))]
}

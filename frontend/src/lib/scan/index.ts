/** Rust로 만든 문서 훑기 엔진(scan-core)을 부른다. 글은 이 브라우저 밖으로 나가지 않는다. */

import init from './scan.wasm?init'

export interface ScanReport {
  words: number
  sentences: number
  minutes: number
  level: '' | '쉬움' | '보통' | '어려움'
  outline: string[]
  summary: string[]
  todos: string[]
  dates: string[]
  money: string[]
  keywords: { word: string; count: number }[]
}

/** 이보다 긴 글은 앞부분만 본다(브라우저가 멈추지 않게). */
export const MAX_SCAN_CHARS = 600_000

interface Exports {
  memory: WebAssembly.Memory
  hp_alloc: (len: number) => number
  hp_free: (ptr: number, len: number) => void
  hp_scan: (ptr: number, len: number) => bigint
}

export function runScan(exports: Exports, text: string): ScanReport {
  const input = new TextEncoder().encode(text.normalize('NFC').slice(0, MAX_SCAN_CHARS))
  const at = exports.hp_alloc(input.length)
  new Uint8Array(exports.memory.buffer, at, input.length).set(input)
  const packed = exports.hp_scan(at, input.length)
  exports.hp_free(at, input.length)
  const out = Number(packed >> 32n)
  const length = Number(packed & 0xffffffffn)
  const json = new TextDecoder().decode(new Uint8Array(exports.memory.buffer, out, length))
  exports.hp_free(out, length)
  return JSON.parse(json) as ScanReport
}

let loading: Promise<Exports> | null = null

export async function scanText(text: string): Promise<ScanReport> {
  loading ??= init().then((instance) => instance.exports as unknown as Exports)
  try {
    return runScan(await loading, text)
  } catch (error) {
    loading = null // 엔진이 멈췄으면 다음에는 새로 띄운다.
    throw error
  }
}

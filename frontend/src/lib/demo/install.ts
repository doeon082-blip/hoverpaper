/** 체험판 주소로 가는 fetch만 브라우저 안 서버로 돌린다. 나머지(파일 받기)는 그대로. */

import { DEMO_ORIGIN, handle } from './server'

export function install(): void {
  const real = globalThis.fetch.bind(globalThis)
  globalThis.fetch = async (input, init) => {
    const url = String(input instanceof Request ? input.url : input)
    if (!url.startsWith(DEMO_ORIGIN)) return real(input, init)
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : init?.body
    return handle(new URL(url), init?.method ?? 'GET', body)
  }
  // 저장 공간이 모자라도 브라우저가 기록을 임의로 지우지 않게 요청한다(거절될 수 있음).
  void navigator.storage?.persist?.()
}

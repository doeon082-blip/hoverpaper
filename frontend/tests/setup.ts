// 무엇: 모든 단위 테스트 전에 도는 준비. 왜: jest-dom 매처와 IndexedDB 대체물, DOM 정리를 한 곳에서.
import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'
import { cleanup, configure } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'

// 화면 조각을 처음 불러올 때는 바쁜 컴퓨터(CI)에서 1초를 넘긴다. 기다리는 시간만 늘린다.
configure({ asyncUtilTimeout: 5_000 })

// jsdom에 없는 화면 API. 동작이 아니라 '있음'만 필요하다.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub
window.matchMedia ??= (query: string) =>
  ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }) as MediaQueryList
window.scrollTo = () => {}
window.scrollBy = () => {}
Element.prototype.scrollIntoView ??= () => {}
Element.prototype.hasPointerCapture ??= () => false
Element.prototype.setPointerCapture ??= () => {}
Element.prototype.releasePointerCapture ??= () => {}

// 테스트는 네트워크를 쓰지 않는다. 필요한 테스트는 fetch를 다시 목으로 바꾼다.
beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new TypeError('테스트에서는 네트워크를 쓰지 않아요'))),
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.clear()
})

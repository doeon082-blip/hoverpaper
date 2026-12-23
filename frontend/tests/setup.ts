// 무엇: 모든 단위 테스트 전에 도는 준비. 왜: jest-dom 매처와 IndexedDB 대체물, DOM 정리를 한 곳에서.
import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

afterEach(() => cleanup())

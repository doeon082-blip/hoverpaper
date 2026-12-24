/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { cpSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// 무엇: 화면 빌드와 단위 테스트 설정. 왜: 한 파일로 두면 테스트도 같은 경로 별칭을 쓴다.
const at = (path: string) => fileURLToPath(new URL(path, import.meta.url))

// pdf.js의 글자 지도와 기본 글꼴. 없으면 한글·일본어 PDF가 깨지거나 비어 보인다.
const pdfAssets = {
  name: 'pdf-assets',
  buildStart() {
    for (const folder of ['cmaps', 'standard_fonts']) {
      cpSync(at(`./node_modules/pdfjs-dist/${folder}`), at(`./public/pdfjs/${folder}`), {
        recursive: true,
      })
    }
  },
}

export default defineConfig({
  plugins: [react(), tailwindcss(), pdfAssets],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // 번들 크기 검사(scripts/check-bundle.mjs)가 조각 관계를 읽는다.
  build: { manifest: true },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/setup.ts'],
    // 여러 번 기다리는 테스트가 부하에서 기본 5초를 넘지 않게.
    testTimeout: 20_000,
  },
})

/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { cpSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'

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

// pdf.js 호환 빌드 안에 core-js(MIT)가 묻혀 있다. 따로 받은 꾸러미가 아니라 licenses.txt에 안 잡힌다.
const CORE_JS = `## core-js (pdf.js 호환 빌드에 포함)

Copyright (c) 2013-2025 Denis Pushkarev (zloirock.ru)
Copyright (c) 2025-2026 CoreJS Company (core-js.io)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
`

// 글꼴(OFL)과 복사해 온 화면 부품(shadcn, MIT)·core-js의 고지. licenses.txt에 안 잡혀 따로 낸다.
const extraLicenses: Plugin = {
  name: 'extra-licenses',
  generateBundle() {
    const parts = [
      ['Source Serif 4', '@fontsource-variable/source-serif-4/LICENSE'],
      ['JetBrains Mono', '@fontsource-variable/jetbrains-mono/LICENSE'],
      ['shadcn/ui', 'shadcn/LICENSE.md'],
    ].map(([name, file]) => `## ${name}\n\n${readFileSync(at(`./node_modules/${file}`), 'utf-8')}`)
    this.emitFile({ type: 'asset', fileName: 'licenses-extra.txt', source: [...parts, CORE_JS].join('\n\n') })
  },
}

export default defineConfig({
  plugins: [react(), tailwindcss(), pdfAssets, extraLicenses],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // 번들 크기 검사(scripts/check-bundle.mjs)가 조각 관계를 읽는다.
  // 배포물에 라이브러리의 저작권 고지를 같이 넣는다(MIT·Apache 조건). .txt라 브라우저에서 바로 읽힌다.
  build: { manifest: true, license: { fileName: 'licenses.txt' } },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/setup.ts'],
    // 여러 번 기다리는 테스트가 부하에서 기본 5초를 넘지 않게.
    testTimeout: 20_000,
  },
})

import { defineConfig } from '@playwright/test'
import { fileURLToPath } from 'node:url'

// 체험판(서버 없음)을 정적 파일로만 띄워 검사한다. 백엔드는 켜지 않는다.
export default defineConfig({
  testDir: './e2e-demo',
  workers: 1,
  reporter: [['list']],
  webServer: {
    command: 'npm run build:demo && npx vite preview --base ./ --outDir dist-demo --host 127.0.0.1 --port 4913 --strictPort',
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    url: 'http://127.0.0.1:4913',
    timeout: 120_000,
  },
})
